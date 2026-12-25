"use client";
// Explicit, consented cloud save. Stores the compact track file, still frames, the
// immutable payload, narrow metric rows and the written report — never raw video.

import { supabase } from "./supabase/client";
import { everyRow, rowsById } from "./supabase/rows";
import { POLICY_VERSION } from "./supabase/config";
import { getAnalysis, getTracks, updateAnalysis } from "./store";
import { templateReport } from "@/engine/report";
import { decodeTracks } from "@/engine/tracks-codec";

async function sha256Hex(bytes: Uint8Array) {
  const d = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function currentUser() {
  const { data } = await supabase().auth.getUser();
  return data.user ?? null;
}

export async function latestConsent(kind: string): Promise<boolean> {
  const { data } = await supabase().from("consents").select("granted").eq("kind", kind).order("created_at", { ascending: false }).limit(1);
  return data?.[0]?.granted ?? false;
}

export async function setConsent(kind: string, granted: boolean) {
  const user = await currentUser();
  if (!user) throw new Error("Sign in first");
  const { error } = await supabase().from("consents").insert({ user_id: user.id, kind, granted, policy_version: POLICY_VERSION });
  if (error) throw error;
}

export async function saveToCloud(id: string, keyframeBlobs: Record<number, Blob>) {
  const sb = supabase();
  const user = await currentUser();
  if (!user) throw new Error("Sign in first");
  const stored = await getAnalysis(id);
  const tracks = await getTracks(id);
  if (!stored || !tracks) throw new Error("Analysis not found on this device");
  const p = stored.payload;
  const uid = user.id;

  await sb.from("profiles").upsert({ id: uid }, { onConflict: "id", ignoreDuplicates: true });

  const { error: aErr } = await sb.from("analyses").insert({
    id,
    owner_id: uid,
    recorded_at: stored.recordedAt,
    requested_shot: p.requested_shot,
    tier: p.tier,
    mode: p.mode,
    status: p.analysis_status,
    status_reason: p.status_reason,
    observed_label: p.observed_shot?.label ?? null,
    observed_prob: p.observed_shot?.probability ?? null,
    capture_confidence: p.capture_confidence,
    technique_index: p.technique_index?.value ?? null,
    engine_version: p.versions.engine,
    metric_version: p.versions.metric_version,
    registry_hash: p.versions.registry_hash,
    input_hash: p.input_hash,
    result_hash: p.result_hash,
    demo: p.demo,
    title: stored.title.slice(0, 120),
    notes: stored.notes,
    tags: stored.tags,
    representative: stored.representative,
  });
  if (aErr && aErr.code !== "23505") throw aErr;

  const trackPath = `${uid}/${id}/tracks.bin`;
  const up = await sb.storage.from("tracks").upload(trackPath, new Blob([tracks as BlobPart], { type: "application/octet-stream" }), { upsert: true, contentType: "application/octet-stream" });
  if (up.error) throw up.error;
  const media: Array<{ owner_id: string; analysis_id: string; bucket: string; path: string; bytes: number }> = [
    { owner_id: uid, analysis_id: id, bucket: "tracks", path: trackPath, bytes: tracks.byteLength },
  ];
  for (const [frame, blob] of Object.entries(keyframeBlobs)) {
    const path = `${uid}/${id}/frame_${frame}.webp`;
    const r = await sb.storage.from("evidence").upload(path, blob, { upsert: true, contentType: "image/webp" });
    if (!r.error) media.push({ owner_id: uid, analysis_id: id, bucket: "evidence", path, bytes: blob.size });
  }

  const obs = await decodeTracks(tracks);
  const report = templateReport(p);
  const results = await Promise.all([
    sb.from("analysis_payloads").upsert({ analysis_id: id, owner_id: uid, payload: p }, { onConflict: "analysis_id", ignoreDuplicates: true }),
    sb.from("observations").upsert(
      { analysis_id: id, owner_id: uid, storage_path: trackPath, bytes: tracks.byteLength, sha256: await sha256Hex(tracks), frame_count: obs.body.length, fps: obs.media.fps },
      { onConflict: "analysis_id", ignoreDuplicates: true },
    ),
    p.metrics.length
      ? sb.from("metric_values").upsert(
          p.metrics.map((m) => ({
            analysis_id: id,
            owner_id: uid,
            metric_id: m.id,
            status: m.status,
            value: m.value,
            uncertainty: m.uncertainty,
            confidence: m.confidence,
            in_range: m.inRange,
            recorded_at: stored.recordedAt,
          })),
          { onConflict: "analysis_id,metric_id", ignoreDuplicates: true },
        )
      : Promise.resolve({ error: null }),
    sb.from("reports").insert({ analysis_id: id, owner_id: uid, generator: report.generator, audience: report.audience, body: report, violations: 0 }),
    sb.from("media_objects").upsert(media, { onConflict: "path", ignoreDuplicates: true }),
  ]);
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
  await updateAnalysis(id, { cloud: { syncedAt: new Date().toISOString() } });
}

/** Load a saved analysis from the account (owner or a linked coach), for any device. */
/** Every saved analysis id is a UUID: anything else is a mistyped link, never a database query. */
export const ANALYSIS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadCloudAnalysis(id: string) {
  if (!ANALYSIS_ID.test(id)) return null;
  const sb = supabase();
  const [{ data: row }, { data: payloadRow }, { data: obsRow }] = await Promise.all([
    sb.from("analyses").select("id, title, recorded_at, owner_id").eq("id", id).maybeSingle(),
    sb.from("analysis_payloads").select("payload").eq("analysis_id", id).maybeSingle(),
    sb.from("observations").select("storage_path").eq("analysis_id", id).maybeSingle(),
  ]);
  if (!row || !payloadRow || !obsRow) return null;
  const file = await sb.storage.from("tracks").download(obsRow.storage_path);
  if (file.error || !file.data) return null;
  const obs = await decodeTracks(new Uint8Array(await file.data.arrayBuffer()));
  const { data: media } = await sb.from("media_objects").select("path").eq("analysis_id", id).eq("bucket", "evidence");
  const keyframes: Record<number, string> = {};
  // One request for every picture, not one each.
  const frames = (media ?? []).flatMap((m) => {
    const f = /frame_(\d+)\.webp$/.exec(m.path)?.[1];
    return f ? [{ path: m.path as string, frame: Number(f) }] : [];
  });
  if (frames.length) {
    const signed = await sb.storage.from("evidence").createSignedUrls(frames.map((f) => f.path), 3600);
    const frameOf = new Map(frames.map((f) => [f.path, f.frame]));
    for (const s of signed.data ?? []) {
      const frame = s.path ? frameOf.get(s.path) : undefined;
      if (frame !== undefined && s.signedUrl) keyframes[frame] = s.signedUrl;
    }
  }
  return { title: row.title ?? "Saved shot", recordedAt: row.recorded_at as string, ownerId: row.owner_id as string, payload: payloadRow.payload as import("@/engine/types").AnalysisPayload, obs, keyframes };
}

/** Delete a saved analysis from the account: its storage objects, then the row (children cascade). */
export async function deleteFromCloud(id: string) {
  const sb = supabase();
  const [{ data: obsRow }, { data: media }] = await Promise.all([
    sb.from("observations").select("storage_path").eq("analysis_id", id).maybeSingle(),
    sb.from("media_objects").select("bucket, path").eq("analysis_id", id),
  ]);
  const byBucket = new Map<string, string[]>();
  if (obsRow?.storage_path) byBucket.set("tracks", [obsRow.storage_path]);
  for (const m of media ?? []) byBucket.set(m.bucket, [...(byBucket.get(m.bucket) ?? []), m.path]);
  for (const [bucket, paths] of byBucket) {
    const { error } = await sb.storage.from(bucket).remove(paths);
    if (error) throw error;
  }
  const { error } = await sb.from("analyses").delete().eq("id", id);
  if (error) throw error;
  // A shared shot profile made from this analysis goes with it.
  await sb.from("shot_profiles").delete().eq("analysis_id", id);
}

// What the account holds about its owner, for "Download my data". Where the database also lets a
// coach read a player's rows, only the person's own are asked for; the rest are rows they are part
// of (a coach's words about their shot, a link, what was done).
const MINE: Array<[table: string, own: string | null, order: string[]]> = [
  ["profiles", "id", ["id"]],
  ["consents", "user_id", ["id"]],
  ["analyses", "owner_id", ["id"]],
  ["analysis_payloads", "owner_id", ["analysis_id"]],
  ["metric_values", "owner_id", ["analysis_id", "metric_id"]],
  ["reports", "owner_id", ["id"]],
  ["baselines", "owner_id", ["id"]],
  ["annotations", null, ["id"]],
  ["coach_links", null, ["coach_id", "player_id"]],
  ["squads", null, ["id"]],
  ["squad_members", null, ["squad_id", "player_id"]],
  ["coach_assessments", null, ["id"]],
  ["assignments", null, ["id"]],
  ["audit_log", null, ["id"]],
];

/** Every row of it, or an error: never a part of it. `here` are the shots on this device (a shared shot may be only here). */
export async function accountData(userId: string, here: string[]): Promise<Record<string, unknown[]>> {
  const all: Record<string, unknown[]> = {};
  for (const [table, own, order] of MINE)
    all[table] = await everyRow((from, to) => {
      let q = supabase().from(table).select("*");
      if (own) q = q.eq(own, userId);
      for (const c of order) q = q.order(c);
      return q.range(from, to);
    });
  const shots = [...new Set([...here, ...(all.analyses as Array<{ id: string }>).map((a) => a.id)])];
  all.shot_profiles = await rowsById(shots, (ids) => supabase().from("shot_profiles").select(PROFILE_COLUMNS).in("analysis_id", ids));
  return all;
}

// ---------- Shot profiles: a shot's signature, shareable for comparison ----------

export interface SharedProfile {
  id: string;
  display_name: string;
  handedness: "right" | "left" | null;
  skill_level: string | null;
  axis: "forward" | "sideways" | null;
  media: "video" | "photo";
  signature: import("@/engine/signature").ShotSignature;
  created_at: string;
  analysis_id: string | null;
  shared: boolean;
}

const PROFILE_COLUMNS = "id, display_name, handedness, skill_level, axis, media, signature, created_at, analysis_id, shared";

/** Share one shot's signature (numbers only) under a chosen name. Returns the profile id. */
export async function shareShotProfile(input: {
  analysisId: string;
  displayName: string;
  handedness: "right" | "left";
  skill: string | null;
  signature: import("@/engine/signature").ShotSignature;
  engineVersion: string;
}): Promise<string> {
  const user = await currentUser();
  if (!user) throw new Error("Sign in first");
  const { data, error } = await supabase()
    .from("shot_profiles")
    .insert({
      analysis_id: input.analysisId,
      display_name: input.displayName.trim().slice(0, 40),
      handedness: input.handedness,
      skill_level: input.skill,
      axis: input.signature.axis,
      media: input.signature.media,
      signature: input.signature,
      shared: true,
      engine_version: input.engineVersion,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function unshareShotProfile(id: string) {
  const { error } = await supabase().from("shot_profiles").delete().eq("id", id);
  if (error) throw error;
}

/** Profiles other players shared (and this player's own), newest first. */
export async function listShotProfiles(limit = 60): Promise<SharedProfile[]> {
  const { data, error } = await supabase().from("shot_profiles").select(PROFILE_COLUMNS).order("created_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []) as SharedProfile[];
}

/** A reference shot from the library, readable only with granted, unexpired rights (enforced by the database). */
export interface LibraryShot {
  id: string;
  shot: "front_foot_defence" | "back_foot_defence";
  axis: "forward" | "sideways" | null;
  media: "video" | "photo";
  signature: import("@/engine/signature").ShotSignature;
  engine_version: string;
  source: string;
  licence_ref: string | null;
  rights_expires_at: string | null;
  permitted_use: string[];
  reference_athletes: { display_name: string; kind: "generated" | "coach_model" | "licensed_athlete"; handedness: "right" | "left" | null } | null;
}

/** The library's reference shots this visitor may compare with (signed in or not). */
export async function listLibraryShots(limit = 60): Promise<LibraryShot[]> {
  const { data, error } = await supabase()
    .from("reference_shots")
    .select("id, shot, axis, media, signature, engine_version, source, licence_ref, rights_expires_at, permitted_use, reference_athletes(display_name, kind, handedness)")
    .order("created_at", { ascending: false })
    .limit(limit)
    // A slow or blocked connection ends as "couldn't be reached", never an endless wait.
    .abortSignal(AbortSignal.timeout(8000));
  if (error) throw error;
  return (data ?? []) as unknown as LibraryShot[];
}

/** Whether the signed-in account is a site admin (the database decides; false when signed out). */
export async function isSiteAdmin(): Promise<boolean> {
  const user = await currentUser().catch(() => null);
  if (!user) return false;
  const { data, error } = await supabase().rpc("is_site_admin");
  if (error) return false;
  return data === true;
}

/** A library reference with its rights, as a site admin sees it (every row, whatever its rights). */
export interface ManagedReference extends LibraryShot {
  rights_status: "pending" | "granted" | "revoked";
  visibility: "private" | "public";
  created_at: string;
}

export async function listManagedReferences(): Promise<ManagedReference[]> {
  const { data, error } = await supabase()
    .from("reference_shots")
    .select("id, shot, axis, media, signature, engine_version, source, licence_ref, rights_expires_at, permitted_use, rights_status, visibility, created_at, reference_athletes(display_name, kind, handedness)")
    .order("created_at", { ascending: false })
    .abortSignal(AbortSignal.timeout(8000));
  if (error) throw error;
  return (data ?? []) as unknown as ManagedReference[];
}

export interface NewReference {
  name: string;
  kind: "coach_model" | "licensed_athlete";
  handedness: "right" | "left";
  signature: import("@/engine/signature").ShotSignature;
  engineVersion: string;
  source: string;
  uses: Array<"compare" | "show_numbers" | "show_pictures" | "pdf">;
  /** ISO date the permission ends; null: no end date. */
  expires: string | null;
  licence: string | null;
  signed: boolean;
}

/** Records a reference and its permission (site admins only: the database refuses anyone else). */
export async function addReference(r: NewReference): Promise<string> {
  const db = supabase();
  const { data: athlete, error: e1 } = await db.from("reference_athletes").insert({ display_name: r.name.trim(), kind: r.kind, handedness: r.handedness }).select("id").single();
  if (e1) throw e1;
  const { data: shot, error: e2 } = await db
    .from("reference_shots")
    .insert({
      athlete_id: athlete.id,
      shot: r.signature.shot,
      axis: r.signature.axis,
      media: r.signature.media,
      signature: r.signature,
      engine_version: r.engineVersion,
      source: r.source.trim(),
      rights_status: r.signed ? "granted" : "pending",
      permitted_use: r.uses,
      licence_ref: r.licence?.trim() || null,
      rights_expires_at: r.expires,
      visibility: r.signed ? "public" : "private",
    })
    .select("id")
    .single();
  if (e2) {
    // Don't leave a player without a shot behind.
    await db.from("reference_athletes").delete().eq("id", athlete.id);
    throw e2;
  }
  return shot.id as string;
}

/** Withdraws a reference's permission: it disappears for everyone at once. */
export async function withdrawReference(id: string) {
  const { error } = await supabase().from("reference_shots").update({ rights_status: "revoked", visibility: "private" }).eq("id", id);
  if (error) throw error;
}
