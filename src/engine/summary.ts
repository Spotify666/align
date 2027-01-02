// The report's first screen: what happened and what to do next, in at most five short
// sentences anyone who plays can follow (a child included), and where the camera was.
// Everything else (measures, ranges, illustrations, drills) stays behind "Details".
// Wording only: no thresholds live here; every judgement comes from the payload.

import { SHOT_DISPLAY } from "./classify";
import { plainRange, plainValue } from "./plain";
import type { AnalysisPayload, CameraView, Metric, TargetShot } from "./types";

export type SummaryKind = "good" | "fix" | "tip" | "info";
export interface SummaryLine {
  kind: SummaryKind;
  text: string;
}
export interface AngleLabel {
  /** On the summary, at the right: "Side angle", "Front angle". */
  short: string;
  /** In the details: where the camera was, in a sentence. */
  long: string;
}
export interface PlainSummary {
  /** The first sentence: the answer. */
  verdict: string;
  tone: "ok" | "warn" | "bad" | "info";
  /** At most four more sentences, so the summary is never more than five. */
  lines: SummaryLine[];
  angle: AngleLabel;
}

const SHOT_NAME: Record<TargetShot, string> = { front_foot_defence: "front-foot defence", back_foot_defence: "back-foot defence" };

const ANGLES: Record<CameraView, AngleLabel> = {
  side_on: { short: "Side angle", long: "Filmed from the side (side-on), level with the batter." },
  front_on: { short: "Front angle", long: "Filmed from the front, from the bowler's end." },
  behind: { short: "Back angle", long: "Filmed from behind the batter." },
  oblique: { short: "Angled view", long: "Filmed at an angle, between side-on and the front." },
  unknown: { short: "Angle unclear", long: "Aline couldn't tell where the camera was." },
};

export function angleLabel(view: CameraView | undefined, kind: "video" | "photo" = "video"): AngleLabel {
  const a = ANGLES[view ?? "unknown"];
  return kind === "photo" ? { short: a.short, long: a.long.replace(/^Filmed/, "Taken") } : a;
}

/** Each measure, said simply: what was good, and what to do when it was low or high. */
type Plain = { good: string; low?: string; high?: string };
const SIMPLE: Record<string, Plain> = {
  line_head: { good: "Your head was right over the ball.", low: "Get your head over your front foot.", high: "Don't let your head go past your front foot." },
  line_shoulder: { good: "Your front shoulder led the way.", low: "Lead with your front shoulder.", high: "Don't lean too far with your front shoulder." },
  line_knee: { good: "Your front knee was over your foot.", low: "Bend your front knee over your foot.", high: "Don't push your front knee past your toes." },
  line_held: { good: "You held your shape until the ball hit the bat.", low: "Hold your shape until the ball hits the bat." },
  sync_spread: { good: "Your foot, knee and shoulder moved together.", high: "Move your foot, knee and shoulder together." },
  set_late: { good: "You were still and ready before the ball came.", high: "Be still and ready before the ball comes." },
  decision_timing: { good: "You moved to the ball at the right time.", low: "Wait a little longer before you move.", high: "Move to the ball a little sooner." },
  stride_length: { good: "You took a good step to the ball.", low: "Take a bigger step forward.", high: "Don't step so far." },
  foot_spread: { good: "You took a good step to the ball.", low: "Take a bigger step forward.", high: "Don't step so far." },
  front_knee_flexion: { good: "Your front knee was bent.", low: "Don't sink so low.", high: "Bend your front knee more." },
  back_knee_extension: { good: "Your back leg was long.", low: "Keep your back leg longer." },
  weight_forward: { good: "Your weight was on your front foot.", low: "Put your weight on your front foot.", high: "Don't fall forward." },
  head_speed_contact: { good: "Your head was still when you hit the ball.", high: "Keep your head still when you hit the ball." },
  trunk_inclination: { good: "You leaned into the shot.", low: "Lean forward a little more.", high: "Don't bend over so much." },
  hands_ahead_of_knee: { good: "Your hands were in front, with the bat pointing down.", low: "Push your hands in front of your front pad.", high: "Don't push your hands out so far." },
  bat_angle_contact: { good: "Your bat pointed down.", low: "Point your bat down more.", high: "Don't tilt your bat so far." },
  contact_ahead_of_knee: { good: "You met the ball next to your front pad.", low: "Meet the ball in front, next to your pad.", high: "Don't reach out for the ball." },
  bat_speed_contact: { good: "Soft hands: the ball dropped near you.", high: "Use soft hands: let the ball come to the bat." },
  bat_pad_gap: { good: "Your bat was close to your pad.", high: "Keep your bat close to your pad." },
  ball_exit_speed: { good: "The ball dropped near you.", high: "Use soft hands so the ball drops near you." },
  balance_over_feet: { good: "You stayed balanced.", high: "Stay balanced over your feet." },
  // The back-foot defence.
  bfd_back_step: { good: "You stepped back toward your stumps.", low: "Step back toward your stumps.", high: "Don't step back onto your stumps." },
  bfd_feet_gap: { good: "Your front foot came back next to your back foot.", high: "Bring your front foot back too." },
  bfd_head: { good: "Your head was over the ball.", low: "Keep your head forward, over the ball.", high: "Don't lean toward the bowler." },
  bfd_tall: { good: "You stood tall.", low: "Keep your feet down, not up on your toes.", high: "Stand tall. Don't sink down." },
  bfd_head_height: { good: "You stood tall.", low: "Stand up tall." },
  bfd_elbow: { good: "Your front elbow was high.", low: "Lift your front elbow up.", high: "Don't lift your elbow so high." },
  bfd_hands_eyes: { good: "You played the ball under your eyes.", low: "Meet the ball a little sooner, under your eyes.", high: "Don't push your hands out in front." },
  bfd_dead_bat: { good: "Soft hands: you stopped the ball.", high: "Don't push at the ball. Just stop it." },
  bfd_back_first: { good: "Your back foot moved first.", low: "Move your back foot first.", high: "Bring your front foot back sooner, right after the back foot." },
  bfd_set_late: { good: "You were still and ready before the ball came.", high: "Be still and ready before the ball comes." },
};

/** The line read from either end of the pitch: the same parts, sideways. */
const SIDEWAYS: Record<string, Plain> = {
  line_head: { good: "Your head was in line with the ball.", low: "Don't let your head fall to the side.", high: "Don't reach across with your head." },
  line_shoulder: { good: "Your front shoulder pointed down the pitch.", low: "Don't open your front shoulder.", high: "Don't dive across with your front shoulder." },
  line_knee: { good: "Your front knee was over your foot.", low: "Don't let your front knee fall in.", high: "Don't push your front knee out." },
  bfd_head: { good: "Your head was in line with the ball.", low: "Don't let your head fall to the side.", high: "Don't reach across with your head." },
  bfd_hands_eyes: { good: "You played the ball under your eyes.", low: "Don't play across your body.", high: "Don't reach away from your body." },
};

const plainOf = (m: Pick<Metric, "id" | "axis">) => (m.axis === "sideways" && SIDEWAYS[m.id]) || SIMPLE[m.id];

/** What went well with this measure, simply (null when it has no simple wording). */
export function simpleGood(m: Pick<Metric, "id" | "axis">): string | null {
  return plainOf(m)?.good ?? null;
}

/** What to do about this measure, simply (null when it was in range or has no simple wording). */
export function simpleFix(m: Pick<Metric, "id" | "axis" | "value" | "range" | "inRange">): string | null {
  const w = plainOf(m);
  if (!w || m.value === null || !m.range || m.inRange !== false) return null;
  if (m.value < m.range.lo) return w.low ?? null;
  if (m.value > m.range.hi) return w.high ?? null;
  return null;
}

/**
 * How the feedback is worded: the plainest words and no numbers; plain words, with friendly numbers
 * in the details; or the number and its target next to the fix as well.
 */
export type ReadingLevel = "simple" | "plain" | "detailed";
/**
 * The analysis level the batter chose (docs/13, decision 3) decides the wording; age stands in when
 * no level has been chosen. Under 13 it is always the plainest, whatever the level (the owner,
 * 2026-12-25: "it should be based on age group"). The measurement is the same at every level.
 */
export type AnalysisLevel = "beginner" | "amateur" | "professional";
const LEVEL_WORDING: Record<AnalysisLevel, ReadingLevel> = { beginner: "simple", amateur: "plain", professional: "detailed" };
export function readingLevel(ageBand: string | null | undefined, level?: AnalysisLevel | null): ReadingLevel {
  if (ageBand === "u13") return "simple";
  if (level) return LEVEL_WORDING[level];
  if (ageBand === "adult" || ageBand === "masters") return "detailed";
  return "plain";
}

type Valued = Pick<Metric, "id" | "unit" | "decimals" | "value" | "range" | "inRange"> & { axis?: Metric["axis"] };
const seconds = (ms: number) => `${Number((Math.abs(ms) / 1000).toFixed(2))} s`;
const isTime = (m: Pick<Metric, "unit">) => m.unit === "ms";
/** A time that can fall either side of the moment (− early, + late). */
const signedTime = (m: Valued) => isTime(m) && !!m.range && m.range.lo < 0;
const when = (ms: number) => (Math.round(ms / 10) === 0 ? "on time" : `${seconds(ms)} ${ms < 0 ? "early" : "late"}`);

/** Signed distances (× height) in words: which way, not a minus sign. */
const DIRECTION: Record<string, [string, string]> = {
  hands_ahead_of_knee: ["behind", "ahead"],
  contact_ahead_of_knee: ["behind", "ahead"],
  bfd_elbow: ["below the shoulder", "above the shoulder"],
  bfd_back_step: ["forward", "back"],
  bfd_feet_gap: ["behind", "in front"],
  bfd_tall: ["higher", "lower"],
};
function direction(m: Valued): [string, string] | null {
  if (m.unit !== "× stature") return null;
  if (DIRECTION[m.id]) return DIRECTION[m.id]!;
  if (m.axis === "forward") return ["behind", "ahead"];
  if (m.axis === "sideways") return ["to the leg side", "to the off side"];
  // Stored before the axis was: along the pitch, the only way it was read then.
  if (m.range && m.range.lo < 0) return ["behind", "ahead"];
  return null;
}
const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;
const side = (m: Valued, v: number) => (v < 0 ? direction(m)![0] : direction(m)![1]);
const yours = (s: string) => s.replace(/of height$/, "of your height");

/** A value in everyday units: seconds, not milliseconds; which way in words, never a minus sign. */
export function friendlyValue(m: Valued): string {
  if (m.value === null) return "–";
  const v = m.value;
  if (m.id === "bfd_back_first" && Math.round(v / 10) < 0) return `front foot first, by ${seconds(v)}`;
  if (signedTime(m) || (isTime(m) && v < 0)) return when(v);
  if (isTime(m)) return seconds(v);
  if (direction(m)) return Math.round(v * 100) === 0 ? "level" : `${pct(v)} of your height ${side(m, v)}`;
  if (m.unit === "× stature/s") return `${pct(v)} of your height a second`;
  if (m.unit === "0–1") return v < 0 ? "behind the back foot" : v > 1 ? "past the front foot" : `${pct(v)} forward`;
  if (m.unit.startsWith("°") && Math.round(v) < 0) return `${Math.round(Math.abs(v))}° ${m.id === "trunk_inclination" ? "backward" : "the other way"}`;
  return yours(plainValue({ ...m, value: Math.abs(v) }));
}

/** Measures whose range only has one end that matters: the most a full value could be. */
const FULL: Record<string, number> = { line_held: 1, back_knee_extension: 180, foot_spread: 1, bfd_head_height: 1 };

/** The target in everyday units ("under 0.15 s"; "3% behind to 16% ahead"; "at least 70% of the time"). */
export function friendlyRange(m: Valued): string {
  if (!m.range) return "";
  const { lo, hi } = m.range;
  if (signedTime(m)) return `${when(lo)} to ${when(hi)}`;
  if (isTime(m)) return lo <= 0 ? `under ${seconds(hi)}` : `${seconds(lo).replace(" s", "")}–${seconds(hi)}`;
  if (direction(m)) {
    const one = (v: number) => (Math.round(v * 100) === 0 ? "level" : `${pct(v)} ${side(m, v)}`);
    if (lo > 0 || hi < 0) return `${pct(Math.min(Math.abs(lo), Math.abs(hi)) * Math.sign(hi || lo))}–${pct(Math.max(Math.abs(lo), Math.abs(hi)))} ${side(m, hi)}`;
    return `${one(lo)} to ${one(hi)}`;
  }
  if (m.unit === "× stature/s") return `under ${Math.round(hi * 100)}% of your height a second`;
  if (lo === 0) return `under ${yours(plainValue({ ...m, value: hi }))}`;
  if (FULL[m.id] === hi) return `at least ${yours(plainValue({ ...m, value: lo }))}`;
  return yours(plainRange(m));
}

/** Of the front foot, front knee (taking the weight) and front shoulder, the one that arrived last. */
export function lastToArrive(p: Pick<AnalysisPayload, "line">): "foot" | "knee" | "shoulder" | null {
  const a = p.line?.arrivals;
  const parts = a ? (["foot", "knee", "shoulder"] as const).filter((k) => a[k].ms !== null) : [];
  return parts.length < 2 ? null : parts.reduce((x, y) => (a![y].ms! > a![x].ms! ? y : x));
}

/** For "together" in time: which part came late, in words, and what to do about it. All three should land together. */
function lateFix(p: AnalysisPayload, m: Pick<Metric, "id" | "inRange" | "value" | "range">): string | null {
  if (m.id !== "sync_spread" || m.inRange !== false || !m.range || m.value === null || m.value <= m.range.hi) return null;
  const last = lastToArrive(p);
  return (
    last && {
      shoulder: "Your front shoulder came late: lean it over the ball as your foot lands.",
      knee: "Your front knee took your weight late: bend it as your foot lands.",
      foot: "Your front foot landed late: step and lean at the same time.",
    }[last]
  );
}

/** The one thing to fix, worded for the reader: with its number and target for adults. */
export function fixSentence(p: AnalysisPayload, m: Metric, level: ReadingLevel = "plain"): string | null {
  const base = lateFix(p, m) ?? simpleFix(m);
  if (!base) return null;
  if (level !== "detailed" || m.value === null || !m.range) return base;
  return `${base.replace(/\.$/, "")} (you: ${friendlyValue(m)}; aim for ${friendlyRange(m)}).`;
}

/** Whether a photo's position could be checked at all. */
const positionRead = (p: AnalysisPayload) => !!p.position_check && !["not_side_on", "not_enough", "not_on_front_foot", "not_on_back_foot"].includes(p.position_check.verdict);

/**
 * The one thing to fix: the check behind the summary's fix, and behind the ring on every picture of
 * the shot, so the words and the pictures always say the same thing. Null: nothing to fix, or
 * nothing that could be checked.
 */
export function fixOf(p: AnalysisPayload): Metric | null {
  if (p.mode === "posture_screen") return (positionRead(p) && p.metrics.find((m) => m.status !== "not_measured" && fixSentence(p, m))) || null;
  if (p.analysis_status !== "valid") return null;
  for (const f of p.priorities) {
    const m = metricOf(p, f.metricId);
    if (m && fixSentence(p, m)) return m;
  }
  return null;
}

/** Why no answer was given, simply. */
const REASON: Record<string, string> = {
  no_stroke: "Aline didn't see a shot being played.",
  no_lowering: "Your head and hips didn't go forward and down, as they do in a defence.",
  camera_zoom: "The camera zoomed in during the shot.",
  ends_early: "Aline couldn't see what your hands did after the ball. That's how it tells a defence from a drive.",
  contact_hidden: "Aline couldn't see the moment the bat met the ball.",
  body_hidden: "Parts of your body were hidden during the shot.",
  body_inconclusive: "Aline couldn't find the bat and ball, and your body alone could fit more than one shot.",
  ball_missing: "Aline couldn't see the ball.",
  bat_missing: "Aline couldn't see the bat.",
  insufficient_evidence: "Aline couldn't see enough of the shot.",
  out_of_distribution: "This doesn't look like a shot Aline knows.",
  ambiguous: "This could be more than one shot.",
  // The back-foot defence's definition, part by part.
  not_back: "Aline didn't see you step back toward your stumps.",
  stride: "Your feet ended a big step apart. In a back-foot defence they finish close together.",
  not_tall: "You went down low. In a back-foot defence you stand tall.",
  not_dead_bat: "Your hands didn't stop at the ball, as they do in a defence.",
  part_unseen: "Part of the shot couldn't be seen from this angle.",
};

/** The problem a recording check found, simply. */
const CAPTURE_PROBLEM: Record<string, string> = {
  chk_body_visible: "Your whole body wasn't in the picture.",
  chk_lighting: "The light was too dark or too bright.",
  chk_contrast: "You were hard to see against the background.",
  chk_blur: "The video was too blurry.",
  chk_stability: "The camera moved too much.",
  chk_single_batter: "There was more than one person in the picture.",
  chk_resolution: "The picture is too small.",
  chk_duration: "The video doesn't show the whole shot.",
  chk_followed: "Aline lost sight of you during the shot.",
  chk_frame_rate: "The video is too jumpy.",
  chk_media_type: "A photo can't show the whole shot.",
};

/** What to do about it next time, simply. */
const CAPTURE_TIP: Record<string, string> = {
  chk_body_visible: "Keep your whole body, head to feet, in the picture.",
  chk_lighting: "Film in good light, with the sun behind the camera.",
  chk_contrast: "Stand in front of a plain background.",
  chk_blur: "Use more light, or slow motion, so the video is sharp.",
  chk_stability: "Keep the phone still: rest it on a bag or a stand.",
  chk_single_batter: "Keep other people out of the picture.",
  chk_resolution: "Film closer, so you fill more of the picture.",
  chk_followed: "Film in good light, with nobody in front of you.",
  chk_duration: "Film from before the ball is bowled until after the shot.",
  chk_frame_rate: "Use slow motion if your phone has it.",
  chk_camera_view: "Film from the side, level with your hips.",
  chk_media_type: "Send a video to check the whole shot.",
};

const DEFAULT_TIPS = ["Film from the side, with your whole body in the picture.", "Film from before the ball is bowled until after the shot."];

function captureTips(p: AnalysisPayload, problemsOnly = false): { problem: string | null; tips: string[] } {
  const order = (s: string) => (s === "fail" ? 0 : s === "warn" ? 1 : 2);
  const bad = p.capture.checks.filter((c) => c.status === "fail" || c.status === "warn").sort((a, b) => order(a.status) - order(b.status));
  // An ordinary 30 pictures a second is worth a tip (slow motion reads timing better), never the blame.
  const problem = bad.filter((c) => c.id !== "chk_frame_rate" || c.status === "fail").map((c) => CAPTURE_PROBLEM[c.id]).find(Boolean) ?? null;
  const tips = [...new Set(bad.map((c) => CAPTURE_TIP[c.id]).filter((t): t is string => !!t))];
  if (!problemsOnly) for (const t of DEFAULT_TIPS) if (tips.length < 2 && !tips.includes(t)) tips.push(t);
  return { problem, tips };
}

const metricOf = (p: AnalysisPayload, id: string) => p.metrics.find((m) => m.id === id) ?? p.observations?.find((m) => m.id === id);
const lower = (s: string) => s[0]!.toLowerCase() + s.slice(1);
const cap = (lines: SummaryLine[]) => {
  const seen = new Set<string>();
  return lines.filter((l) => l.text && !seen.has(l.text) && seen.add(l.text)).slice(0, 4);
};

/**
 * The summary of an analysis: the answer first, then at most four short lines (what went well,
 * the one thing to fix, what to remember or do next). Every sentence is plain words, no numbers
 * beyond counting, no units.
 */
export function plainSummary(p: AnalysisPayload, opts: { mediaKind?: "video" | "photo"; otherShot?: TargetShot | null; level?: ReadingLevel; unchosen?: boolean } = {}): PlainSummary {
  const level = opts.level ?? "plain";
  const shot: TargetShot = p.requested_shot ?? "front_foot_defence";
  const name = SHOT_NAME[shot];
  const kind = opts.mediaKind ?? (p.mode === "posture_screen" ? "photo" : "video");
  const angle = angleLabel(p.camera_view, kind);
  const media = kind === "photo" ? (p.photo_set ? "photos" : "photo") : "video";

  // A photo: how the position measures up.
  if (p.mode === "posture_screen") {
    const c = p.position_check;
    const graded = positionRead(p);
    const fix = fixOf(p);
    const verdicts: Record<NonNullable<typeof c>["verdict"], [string, PlainSummary["tone"]]> = {
      matches: ["Your position looks right.", "ok"],
      mostly: ["Your position is nearly right.", "ok"],
      partly: ["Your position is partly right.", "warn"],
      doesnt_match: ["Your position needs work.", "warn"],
      not_on_front_foot: ["This doesn't look like a front-foot position.", "warn"],
      not_on_back_foot: ["This doesn't look like a back-foot position.", "warn"],
      not_enough: [`Aline couldn't see enough of you in the ${media}.`, "warn"],
      not_side_on: [`Aline can't check this ${media} from this angle.`, "info"],
    };
    const [verdict, tone] = c ? verdicts[c.verdict] : [`Aline couldn't check this ${media}.`, "warn" as const];
    const ms = p.metrics.filter((m) => m.value !== null && m.status !== "not_measured");
    const goods = graded ? ms.filter((m) => m.inRange === true).map(simpleGood).filter((t): t is string => !!t) : [];
    const lines: SummaryLine[] = [];
    if (graded && c && c.checked > 0) lines.push({ kind: "info", text: `${c.met} of ${c.checked} checks are right.` });
    if (goods[0]) lines.push({ kind: "good", text: goods[0] });
    if (fix) lines.push({ kind: "fix", text: fixSentence(p, fix, level)! });
    if (c?.verdict === "not_side_on" || c?.angled) lines.push({ kind: "tip", text: "Take the photo from the side to check more." });
    lines.push({ kind: "tip", text: "Send a video to check the whole shot." });
    return { verdict, tone, lines: cap(lines), angle };
  }

  if (p.analysis_status === "capture_failed") {
    const { problem, tips } = captureTips(p);
    const lines: SummaryLine[] = [
      { kind: "info", text: problem ?? `Aline couldn't find you clearly in the ${media}.` },
      ...tips.slice(0, 2).map((t) => ({ kind: "tip" as const, text: t })),
    ];
    return { verdict: `Aline couldn't read this ${media}.`, tone: "bad", lines: cap(lines), angle };
  }

  // A front-foot analysis that saw the back-foot defence's whole definition.
  if (p.status_reason === "looks_back_foot") {
    return {
      verdict: "This looks like a back-foot defence.",
      tone: "info",
      lines: cap([
        { kind: "info", text: "You stepped back, stood tall and didn't step forward." },
        { kind: "info", text: "Aline checked it as a front-foot defence, so there is no score." },
        opts.otherShot === "back_foot_defence"
          ? { kind: "tip", text: "Tap “Check as back-foot defence” to get your feedback." }
          : { kind: "tip", text: "Choose “Back-foot defence” when you check it again." },
      ]),
      angle,
    };
  }

  if (p.analysis_status === "invalid_for_requested_analysis") {
    const seen = p.observed_shot;
    const lines: SummaryLine[] = [];
    if (seen && seen.label !== "unknown") lines.push({ kind: "info", text: `It looks more like a ${lower(SHOT_DISPLAY[seen.label])}.` });
    if (REASON[p.status_reason]) lines.push({ kind: "info", text: REASON[p.status_reason]! });
    if (opts.otherShot) lines.push({ kind: "tip", text: `Tap “Check as ${SHOT_NAME[opts.otherShot]}” to get feedback on it.` });
    // The batter didn't say which shot it was: say what Aline grades, not what it "isn't".
    if (opts.unchosen) {
      lines.push({ kind: "tip", text: "Aline grades the front-foot and the back-foot defence today." });
      return { verdict: "Aline doesn't grade this shot yet.", tone: "bad", lines: cap(lines), angle };
    }
    lines.push({ kind: "tip", text: `To check a ${name}, record one and try again.` });
    return { verdict: `This is not a ${name}.`, tone: "bad", lines: cap(lines), angle };
  }

  if (p.analysis_status === "uncertain_shot") {
    const { problem, tips } = captureTips(p);
    const lines: SummaryLine[] = [];
    lines.push({ kind: "info", text: REASON[p.status_reason] ?? problem ?? "Aline couldn't see enough of the shot." });
    if (problem && REASON[p.status_reason]) lines.push({ kind: "info", text: problem });
    for (const t of tips.slice(0, 2)) lines.push({ kind: "tip", text: t });
    return { verdict: opts.unchosen ? "Aline can't tell which shot this is." : `Aline can't tell if this is a ${name}.`, tone: "warn", lines: cap(lines), angle };
  }

  // Valid: the shot is confirmed. What went well, the one fix, what to remember.
  const goods: string[] = [];
  for (const s of p.strengths) {
    const m = metricOf(p, s.metricId);
    const t = m ? simpleGood(m) : null;
    if (t && !goods.includes(t)) goods.push(t);
  }
  const fix = fixOf(p);
  // With nothing listed as a strength, the measures inside their range speak for it.
  if (!goods.length) for (const m of p.metrics) if (m.inRange === true && m.value !== null) { const t = simpleGood(m); if (t && !goods.includes(t)) goods.push(t); }
  const lines: SummaryLine[] = goods.slice(0, 2).map((t) => ({ kind: "good" as const, text: t }));
  if (fix) lines.push({ kind: "fix", text: fixSentence(p, fix, level)! });
  else lines.push({ kind: "good", text: "Nothing big to fix. Keep it up." });
  const cue = p.plan?.cue?.trim();
  if (cue) lines.push({ kind: "tip", text: `Remember: “${cue.replace(/\.$/, "")}.”` });
  return { verdict: `This is a ${name}.`, tone: "ok", lines: cap(lines), angle };
}
