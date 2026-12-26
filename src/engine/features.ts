// Stage E (part 1) — multimodal shot features across the temporal window.
// Each feature records which modality it came from so that acceptance can demand
// body + bat + ball while rejection may rest on fewer signals.

import { angleFromVertical, argmax, round, smooth, supported } from "./math";
import { handsForward, handsSeries } from "./events";
import { type Scene, sweetSpot } from "./scene";
import type { DeliveryContext, ShotFeature } from "./types";
import type { EventSet } from "./events";

export type FeatureId =
  | "front_stride"
  | "back_foot"
  | "contact_height"
  | "hands_height"
  | "back_knee_height"
  | "bat_angle"
  | "bat_speed"
  | "follow_through"
  | "follow_height"
  | "rotation"
  | "length_short"
  | "ball_exit"
  | "contact_found"
  // Hands stand in for the bat when it isn't tracked (body modality).
  | "hand_speed"
  | "hands_follow"
  | "hands_finish"
  | "hands_across"
  | "head_height"
  | "hands_rise";

export interface FeatureSet {
  values: Partial<Record<FeatureId, number>>;
  /** Features derived from speeds at < 60 fps carry wider tolerance. */
  coarseTiming: boolean;
  /** How far above its lowest point the hands are 0.7 s after it (× stature), when the clip shows them: a drive is still rising then, a defence isn't. */
  handsStillUp: number | null;
  refFrame: number;
  list: ShotFeature[];
}

const avg = (xs: number[]) => {
  const v = xs.filter(Number.isFinite);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
};

/** True when the ball was tracked through most of the stroke window, so "no contact" is an observation, not a gap. */
function ballSeenThroughStroke(scene: Scene, events: EventSet): boolean {
  const start = events.byType.front_foot_plant?.frame ?? events.byType.backswing_top?.frame;
  if (start === undefined || !scene.dt) return false;
  const end = Math.min(scene.n - 1, start + Math.round(0.3 / scene.dt));
  let seen = 0;
  for (let i = start; i <= end; i++) if (scene.ball[i]) seen++;
  return seen / (end - start + 1) >= 0.7;
}

/** How far the shoulders turn round from the stance by `to`, by the 3D estimate (a share of 90°, each frame read with those round it); null without one. */
function estimatedTurn(scene: Scene, early: number, to: number): number | null {
  if (!scene.estimate || !scene.dt) return null;
  const line = Array.from({ length: to + 1 }, (_, i): [number, number] | null => {
    const [a, b] = [scene.estimate!(i, "front_shoulder"), scene.estimate!(i, "back_shoulder")];
    if (!a || !b) return null;
    const long = Math.hypot(a[0] - b[0], a[2] - b[2]);
    return long > 0.05 ? [(a[0] - b[0]) / long, (a[2] - b[2]) / long] : null;
  });
  const facing = (from: number, upTo: number): [number, number] | null => {
    const got = line.slice(Math.max(0, from), upTo).filter((v): v is [number, number] => !!v);
    return got.length ? [got.reduce((t, v) => t + v[0], 0), got.reduce((t, v) => t + v[1], 0)] : null;
  };
  const stance = facing(0, early);
  if (!stance) return null;
  const r = Math.max(1, Math.round(0.07 / scene.dt));
  let most: number | null = null;
  for (let i = early; i <= to; i++) {
    const now = facing(i - r, i + r + 1);
    if (now) most = Math.max(most ?? 0, Math.abs(Math.atan2(stance[0] * now[1] - stance[1] * now[0], stance[0] * now[0] + stance[1] * now[1])));
  }
  return most === null ? null : Math.min(1, most / (Math.PI / 2));
}

export function extractFeatures(scene: Scene, events: EventSet, delivery: DeliveryContext): FeatureSet {
  const S = scene.stature;
  const n = scene.n;
  const values: FeatureSet["values"] = {};
  const list: ShotFeature[] = [];
  const add = (id: FeatureId, value: number, f: Omit<ShotFeature, "id" | "value">) => {
    if (!Number.isFinite(value)) return;
    values[id] = value;
    list.push({ id: `feat_${id}`, value: round(value, 3), ...f });
  };

  const contact = events.byType.contact;
  const plant = events.byType.front_foot_plant;
  const refFrame = Math.min(n - 1, contact?.frame ?? plant?.frame ?? Math.round(n * 0.6));
  const dt = scene.dt;
  const coarseTiming = !dt || 1 / dt < 60;
  let handsStillUp: number | null = null;
  const early = Math.max(2, Math.round(n * 0.15));

  // --- Body ---
  const frontF = Array.from({ length: n }, (_, i) => scene.get(i, "front_ankle")?.f ?? NaN);
  const backF = Array.from({ length: n }, (_, i) => scene.get(i, "back_ankle")?.f ?? NaN);
  const frontStart = avg(frontF.slice(0, early));
  const backStart = avg(backF.slice(0, early));
  const end = contact ? Math.min(n - 1, contact.frame + 2) : n - 1;
  const frontMax = Math.max(...frontF.slice(0, end + 1).filter(Number.isFinite));
  const backMin = Math.min(...backF.slice(0, end + 1).filter(Number.isFinite));
  const stride = (frontMax - frontStart) / S;
  add("front_stride", stride, {
    label: "Front-foot movement",
    unit: "× stature",
    reading: stride > 0.2 ? "front foot strides toward the bowler" : "little forward stride",
    evidenceIds: plant ? [plant.id, `frame_${plant.frame}`] : [],
    modality: "body",
  });
  // Frontal views anchor forward positions on the back ankle, so its own travel is unobservable.
  // A moving camera is followed by anchoring on the back ankle, so its travel is unobservable too.
  const backMove = scene.plane === "frontal" || scene.cameraMoving ? NaN : (backMin - backStart) / S;
  add("back_foot", backMove, {
    label: "Back-foot movement",
    unit: "× stature",
    reading: backMove < -0.06 ? "back foot moves back toward the stumps" : "back foot stays put",
    evidenceIds: events.byType.back_foot_commit ? [events.byType.back_foot_commit.id] : [],
    modality: "body",
  });

  // One hand is often hidden by the bat or gloves; both wrists, weighted by how steadily each is tracked.
  const handsU = handsSeries(scene, "u")[refFrame];
  if (handsU !== undefined && Number.isFinite(handsU)) {
    const h = handsU / S;
    add("hands_height", h, {
      label: "Hands height",
      unit: "× stature",
      reading: h > 0.75 ? "hands high" : h > 0.6 ? "hands around chest height" : h < 0.32 ? "hands very low" : "hands around waist height",
      evidenceIds: [`frame_${refFrame}`],
      modality: "body",
    });
  }
  // Filmed along the pitch, the back knee is often hidden behind the front leg right at
  // contact: read it from the nearest frame within 0.08 s where it is seen (it changes
  // little that quickly; a sweeper's knee is down well before contact).
  const near = Math.max(1, Math.round(0.08 / (dt || 1 / 30)));
  let bk: { u: number } | null = null;
  let bkFrame = refFrame;
  for (let d = 0; d <= near && !bk; d++) {
    for (const f of d ? [refFrame - d, refFrame + d] : [refFrame]) {
      const p = f >= 0 && f < n ? scene.get(f, "back_knee") : null;
      if (p) {
        bk = p;
        bkFrame = f;
        break;
      }
    }
  }
  if (bk) {
    add("back_knee_height", bk.u / S, {
      label: "Back-knee height",
      unit: "× stature",
      reading: bk.u / S < 0.12 ? "back knee down (kneeling)" : "back knee off the ground",
      evidenceIds: [`frame_${bkFrame}`],
      modality: "body",
    });
  }

  // Trunk rotation: 3D yaw when depth exists, the 3D pose estimate when filmed along the
  // pitch, else the side-on projected shoulder-width proxy.
  if (!scene.depth && scene.estYaw) {
    const yaw = (i: number) => scene.estYaw!(i, "front_shoulder", "back_shoulder");
    const y0 = avg(Array.from({ length: early }, (_, i) => yaw(i)));
    let maxRot = 0;
    for (let i = 0; i <= Math.min(n - 1, refFrame + Math.round(n * 0.15)); i++) {
      const y = yaw(i);
      if (Number.isFinite(y)) maxRot = Math.max(maxRot, Math.abs(y - y0));
    }
    if (Number.isFinite(y0)) {
      const rot = Math.min(1, maxRot / (Math.PI / 2));
      add("rotation", rot, {
        label: "Trunk rotation (3D estimate)",
        unit: "fraction of 90°",
        reading: rot > 0.4 ? "large trunk rotation" : "limited trunk rotation",
        evidenceIds: [`frame_${refFrame}`],
        modality: "body",
      });
    }
  } else if (scene.depth) {
    const yaw = (i: number) => {
      const a = scene.depth!(i, "front_shoulder");
      const b = scene.depth!(i, "back_shoulder");
      return a && b ? Math.atan2(a[2] - b[2], a[0] - b[0]) : NaN;
    };
    const y0 = avg(Array.from({ length: early }, (_, i) => yaw(i)));
    let maxRot = 0;
    for (let i = 0; i <= Math.min(n - 1, refFrame + Math.round(n * 0.15)); i++) {
      const y = yaw(i);
      if (Number.isFinite(y)) maxRot = Math.max(maxRot, Math.abs(y - y0));
    }
    const rot = Math.min(1, maxRot / (Math.PI / 2));
    add("rotation", rot, {
      label: "Trunk rotation",
      unit: "fraction of 90°",
      reading: rot > 0.4 ? "large trunk rotation" : "limited trunk rotation",
      evidenceIds: [`frame_${refFrame}`],
      modality: "body",
    });
  } else {
    const width = (i: number) => {
      const a = scene.get(i, "front_shoulder");
      const b = scene.get(i, "back_shoulder");
      return a && b ? Math.abs(a.f - b.f) : NaN;
    };
    const w0 = avg(Array.from({ length: early }, (_, i) => width(i)));
    let wMin = Infinity;
    for (let i = early; i <= Math.min(n - 1, refFrame + Math.round(n * 0.15)); i++) {
      const w = width(i);
      if (Number.isFinite(w)) wMin = Math.min(wMin, w);
    }
    if (Number.isFinite(w0) && w0 > 0.05 * S && Number.isFinite(wMin)) {
      const narrowed = Math.max(0, Math.min(1, 1 - wMin / w0));
      // The shoulders also close up in the picture when a batter only leans over the ball, and the tracker loses the far one
      // behind the body: a defence read like a pull. A turn shows in the 3D estimate too, so it is as far as both say.
      const turned = estimatedTurn(scene, early, Math.min(n - 1, refFrame + Math.round(n * 0.15)));
      const rot = turned === null ? narrowed : Math.min(narrowed, turned);
      add("rotation", rot, {
        label: "Trunk rotation (2D proxy)",
        unit: "fraction",
        reading: rot > 0.4 ? "large trunk rotation" : "limited trunk rotation",
        evidenceIds: [`frame_${refFrame}`],
        modality: "body",
      });
    }
  }

  // --- Bat ---
  const h = scene.batHandle[refFrame];
  const t = scene.batToe[refFrame];
  if (h && t) {
    const ang = angleFromVertical([h.f, h.u], [t.f, t.u]);
    add("bat_angle", ang, {
      label: "Bat angle at contact",
      unit: "° from vertical",
      reading: ang > 50 ? "horizontal bat" : ang > 30 ? "angled bat" : "vertical bat",
      evidenceIds: contact ? [contact.id, `frame_${refFrame}`] : [`frame_${refFrame}`],
      modality: "bat",
    });
  }
  if (dt) {
    const speedAt = (i: number) => {
      const a = sweetSpot(scene, i - 1);
      const b = sweetSpot(scene, i + 1);
      return a && b ? Math.hypot(b.f - a.f, b.u - a.u) / (2 * dt) : NaN;
    };
    const k = Math.max(1, Math.round(0.017 / dt));
    const sp = Math.max(...[-k, 0, k].map((o) => speedAt(refFrame + o)).filter(Number.isFinite));
    // Below 60 fps a ±1-frame difference spans most of the downswing, so speed is withheld.
    // Filmed along the pitch, the bat's forward travel is out of plane: speed would read low.
    if (Number.isFinite(sp) && !coarseTiming && scene.plane === "sagittal") {
      add("bat_speed", sp / S, {
        label: "Bat speed near contact",
        unit: "× stature/s",
        reading: sp / S > 5 ? "fast bat through contact" : sp / S < 3 ? "slow, controlled bat" : "moderate bat speed",
        evidenceIds: [`frame_${refFrame}`],
        modality: "bat",
      });
    }
    // Follow-through: sweet-spot path length and peak height in 400 ms after contact.
    const win = Math.round(0.4 / dt);
    let path = 0;
    let have = 0;
    for (let i = refFrame; i < Math.min(n - 1, refFrame + win); i++) {
      const a = sweetSpot(scene, i);
      const b = sweetSpot(scene, i + 1);
      if (a && b) {
        path += Math.hypot(b.f - a.f, b.u - a.u);
        have++;
      }
    }
    if (have > win * 0.5) {
      add("follow_through", path / S, {
        label: "Bat travel after contact",
        unit: "× stature",
        reading: path / S > 0.7 ? "long follow-through" : "short, checked follow-through",
        evidenceIds: events.byType.follow_through ? [events.byType.follow_through.id] : [],
        modality: "bat",
      });
      const heights = Array.from({ length: win }, (_, o) => sweetSpot(scene, refFrame + o)?.u ?? NaN);
      const top = argmax(heights);
      if (top >= 0) {
        const fh = heights[top]! / S;
        add("follow_height", fh, {
          label: "Follow-through height",
          unit: "× stature",
          reading: fh > 0.85 ? "bat finishes high" : "bat finishes low",
          evidenceIds: [`frame_${refFrame + top}`],
          modality: "bat",
        });
      }
    }
  }

  // --- Hands ---
  // A defence pushes the hands forward and stops them low; drives and pulls swing them
  // fast and finish high. Speeds and path need the side-on plane; height is seen anywhere.
  // Computed whether or not the bat is tracked: the hands are body evidence in their own right.
  if (dt) {
    // Measured where the hands reach furthest forward, so the reading doesn't depend on
    // how contact was found (ball, mark or hands).
    const r = Math.max(1, Math.round(0.02 / dt));
    const fwd = handsForward(scene, refFrame, r);
    const win = Math.round(0.4 / dt);
    if (fwd) {
      const { at, hf, hu, speed } = fwd;
      // Extremes (lowest, highest) only from readings their neighbours back up (see
      // supported): smoothing a lone stray reading would copy it onto the frames around it.
      const near = Math.max(1, Math.round(0.04 / dt));
      const handU = smooth(supported(handsSeries(scene, "u"), near), r);
      if (scene.plane === "sagittal") {
        const k = Math.max(1, Math.round(0.03 / dt));
        const sp = Math.max(...speed.slice(Math.max(0, at - k), at + k + 1).filter(Number.isFinite));
        add("hand_speed", sp / S, {
          label: "Hand speed at the end of the push",
          unit: "× stature/s",
          reading: sp / S > 1.8 ? "hands still moving fast — swung through" : sp / S < 1 ? "hands checked — stopped at the ball" : "hands partly checked",
          evidenceIds: [`frame_${at}`],
          modality: "body",
        });
        // From contact: a defence is a dead bat, so the hands barely move once bat meets ball.
        let path = 0;
        let have = 0;
        for (let i = refFrame; i < Math.min(n - 1, refFrame + win); i++) {
          if (Number.isFinite(hf[i]!) && Number.isFinite(hf[i + 1]!)) {
            path += Math.hypot(hf[i + 1]! - hf[i]!, hu[i + 1]! - hu[i]!);
            have++;
          }
        }
        if (have > win * 0.5)
          add("hands_follow", path / S, {
            label: "Hand travel after contact",
            unit: "× stature",
            reading: path / S > 0.45 ? "hands carry on through" : "hands stay where they met the ball",
            evidenceIds: [`frame_${at}`],
            modality: "body",
          });
      }
      if (scene.across) {
        // Filmed along the pitch: horizontal-bat shots swing the hands across the body.
        const x = Array.from({ length: n }, (_, i) => {
          const a = scene.across!(i, "front_wrist");
          const b = scene.across!(i, "back_wrist");
          return Number.isFinite(a) && Number.isFinite(b) ? (a + b) / 2 : Number.isFinite(a) ? a : b;
        });
        const span = supported(x, near)
          .slice(Math.max(0, at - Math.round(0.15 / dt)), Math.min(n, at + win))
          .filter(Number.isFinite);
        if (span.length > win * 0.5) {
          const range = (Math.max(...span) - Math.min(...span)) / S;
          add("hands_across", range, {
            label: "Hands across the body",
            unit: "× stature",
            reading: range > 0.35 ? "hands swing across the body" : "hands stay in line",
            evidenceIds: [`frame_${at}`],
            modality: "body",
          });
        }
      }
      // Front-foot shots take the head low over the front knee; back-foot shots stay tall.
      // Seen from any camera position (it is vertical), unlike stride from the bowler's end.
      const k = Math.round(0.15 / dt);
      const headU = supported(
        Array.from({ length: n }, (_, i) => scene.get(i, "head")?.u ?? NaN),
        Math.max(1, Math.round(0.04 / dt)),
      );
      const heads = headU.slice(Math.max(0, refFrame - k), refFrame + k + 1).filter(Number.isFinite);
      if (heads.length > k) {
        const hh = Math.min(...heads) / S;
        add("head_height", hh, {
          label: "Head height at the stroke",
          unit: "× stature",
          reading: hh < 0.8 ? "head low, over the front leg" : "head stays tall",
          evidenceIds: [`frame_${refFrame}`],
          modality: "body",
        });
      }
      // How far the hands rise from the lowest point of the downswing (where they meet a
      // front-foot ball): a dead bat stays there; a push or drive lifts through. Measured
      // from the low point, so an early or late contact estimate doesn't change it, and
      // relative, so camera height and stance cancel.
      const k3 = Math.round(0.3 / dt);
      // After the top of the backlift only, so the backlift itself never counts as a rise.
      const top = events.byType.backswing_top?.frame;
      const from = Math.max(0, refFrame - k3, top !== undefined && top < refFrame ? top : 0);
      // A highest-minus-lowest reading magnifies landmark jitter, so the hand track is
      // smoothed over ±50 ms first (a stroke's rise lasts far longer than that).
      const hs = smooth(handU, Math.max(1, Math.round(0.05 / dt)));
      let low = -1;
      for (let i = from; i <= Math.min(n - 1, refFrame + k3); i++)
        if (Number.isFinite(hs[i]!) && (low < 0 || hs[i]! < hs[low]!)) low = i;
      const end = low < 0 ? [] : hs.slice(low + Math.round(0.6 / dt), low + Math.round(0.8 / dt) + 1).filter(Number.isFinite);
      if (end.length) handsStillUp = (end.reduce((a, b) => a + b, 0) / end.length - hs[low]!) / S;
      const later = low >= 0 ? hs.slice(low, Math.min(n, low + win)).filter(Number.isFinite) : [];
      if (low >= 0 && later.length > win * 0.5) {
        const rise = (Math.max(...later) - hs[low]!) / S;
        add("hands_rise", rise, {
          label: "Hands rise after meeting the ball",
          unit: "× stature",
          reading: rise > 0.12 ? "hands lift through the ball" : "hands stay where they met the ball",
          evidenceIds: [`frame_${low}`],
          modality: "body",
        });
      }
      const after = handU.slice(refFrame, Math.min(n, refFrame + win)).filter(Number.isFinite);
      if (after.length > win * 0.5) {
        const top = Math.max(...after) / S;
        add("hands_finish", top, {
          label: "Hands height after contact",
          unit: "× stature",
          reading: top > 0.8 ? "hands finish high" : "hands finish low",
          evidenceIds: [`frame_${at}`],
          modality: "body",
        });
      }
    }
  }

  // --- Ball ---
  if (delivery.available && delivery.length) {
    add("length_short", delivery.length.short, {
      label: "Short-ball probability",
      unit: "probability",
      reading: delivery.length.short > 0.6 ? "short-pitched delivery" : delivery.length.short < 0.3 ? "full or good-length delivery" : "length unclear",
      evidenceIds: delivery.evidenceIds,
      modality: "ball",
    });
  }
  const contactReliable = contact && contact.confidence >= 0.5;
  let contactHeight = NaN;
  let contactModality: ShotFeature["modality"] = "ball";
  if (contactReliable) {
    const b = scene.ball[contact.frame];
    const ss = sweetSpot(scene, contact.frame);
    if (b) contactHeight = b.u / S;
    else if (ss) {
      contactHeight = ss.u / S;
      contactModality = "bat";
    }
  } else if (delivery.heightAtBatterRel !== null) {
    contactHeight = delivery.heightAtBatterRel;
  }
  add("contact_height", contactHeight, {
    label: "Contact height",
    unit: "× stature",
    reading:
      contactHeight > 0.8 ? "contact above shoulder height" : contactHeight > 0.55 ? "contact near chest height" : contactHeight < 0.3 ? "contact below the knee" : "contact around thigh height",
    evidenceIds: contactReliable ? [contact.id] : delivery.evidenceIds,
    modality: contactModality,
  });

  const ballCount = scene.ball.filter(Boolean).length;
  if (ballCount >= 4 && dt) {
    // Filmed along the pitch the ball leaves mostly toward or away from the camera, so
    // its image speed would understate a drive: not observed rather than biased. At any frame rate:
    // a ball that leaves the bat crosses the picture over whole frames, so 30 a second say it as well as 120, and without it
    // a drive at 30 fps read as a defence (tests/real-movement.test.ts).
    if (contactReliable && scene.plane === "sagittal") {
      const pts: { f: number; u: number; i: number }[] = [];
      for (let i = contact.frame + 1; i <= Math.min(n - 1, contact.frame + Math.round(0.08 / dt) + 1); i++) {
        const b = scene.ball[i];
        if (b) pts.push({ ...b, i });
      }
      if (pts.length >= 2) {
        const a = pts[0]!;
        const b = pts[pts.length - 1]!;
        const v = Math.hypot(b.f - a.f, b.u - a.u) / ((b.i - a.i) * dt);
        add("ball_exit", v / S, {
          label: "Ball speed off the bat",
          unit: "× stature/s",
          reading: v / S > 5 ? "ball leaves the bat fast" : "ball deadened off the bat",
          evidenceIds: [contact.id],
          modality: "ball",
        });
      }
    }
    if (contactReliable) {
      add("contact_found", 1, {
        label: "Bat–ball contact",
        unit: "flag",
        reading: "bat meets ball",
        evidenceIds: [contact.id],
        modality: "bat+ball",
      });
    } else if (scene.batHandle.some(Boolean) && ballSeenThroughStroke(scene, events)) {
      add("contact_found", 0, {
        label: "Bat–ball contact",
        unit: "flag",
        reading: "ball passes without contact",
        evidenceIds: [],
        modality: "bat+ball",
      });
    }
  }

  return { values, coarseTiming, handsStillUp, refFrame, list };
}
