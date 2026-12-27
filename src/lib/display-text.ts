// What the screen shows of a stored result, in a reader's words. The owner, 2026-11-17: "This em dash
// itself gives a clear indicator of being AI generated completely and doesn't feel genuine."
// The app's own copy is written without them; the analysis's own sentences (a strength, a reason,
// a capture check) stay exactly as stored, since the result must stay byte-identical to the locked
// front-foot build, and are changed here only on their way to the screen, the print layout and
// the PDF:
//   - an em dash joins with a comma; one standing alone for "no value" becomes an en dash;
//   - milliseconds are seconds, as everywhere on a report (standing rule 8);
//   - the engine's own reading after a finding ("Measured -0.06 × stature vs range …") goes: the
//     screen says the number itself, in words;
//   - a drill's amount is said, not multiplied ("4 sets × 6 balls": 4 sets of 6 balls);
//   - a generated example says so in plain words;
//   - the few phrases written for engineers ("the required landmarks were not visible at the needed
//     frames") are said plainly (`PLAIN`).

/** One piece of text: " — " joins two clauses with a comma; a lone "—" (no value) becomes "–". */
export const undash = (s: string): string => (s.trim() === "—" ? "–" : s.replace(/\s*—\s*/g, ", "));

/** The engine's own phrase, and the same thing in a reader's words. */
export const PLAIN: ReadonlyArray<readonly [string, string]> = [
  ["it needs depth from the 3D Session tier (two calibrated phones)", "it needs two cameras set up together"],
  ["the frame rate is below 60 fps, so timing precision is unsupported", "it needs a video of 60 pictures a second or more"],
  ["contact was not located reliably", "the moment of contact wasn't clear"],
  ["the required landmarks were not visible at the needed frames", "the parts of the body it needs weren't seen at that moment"],
  ["it needs at least 6 valid deliveries", "it needs at least 6 confirmed shots"],
  ["Ball not visible in enough frames, line and length are not claimed.", "The ball wasn't seen for long enough, so its line and length aren't given."],
  ["Ball not visible: no line, length or bounce claims are made.", "The ball wasn't seen, so its line, length and bounce aren't given."],
  ["Align provisional coaching range v0.1 (coach-authored, not yet validated)", "Aline's own coaching range, not yet tested on measured players."],
  ["Shot confidence comes from a transparent prototype model; it is not yet calibrated on labelled cricket clips.", "How sure Aline is of the shot is an early figure, not yet checked against labelled cricket clips."],
  ["(batting hand and toes disagree)", "(the batting hand and the toes disagree)"],
  ["Trunk rotation (2D proxy)", "Body turn"],
  ["Trunk rotation (3D estimate)", "Body turn"],
  ["large trunk rotation", "the body turned a lot"],
  ["limited trunk rotation", "the body turned a little"],
];

const inSeconds = (ms: string) => String(Number((Number(ms) / 1000).toFixed(3)));

/** One of the engine's sentences as a reader sees it. */
export function plainWords(s: string): string {
  if (s.startsWith("DEMO DATA")) return "A made-up example, not a real recording.";
  return PLAIN.reduce((t, [from, to]) => t.replace(from, to), undash(s))
    .replace(/\s*Measured -?[\d.]+[^.]*? vs range .*$/, "")
    .replace(/(\d+)(?: sets)? × (\d+)/g, "$1 sets of $2")
    .replace(/(\d+)(?:(–)(\d+))? ms\b/g, (_, a: string, dash?: string, b?: string) => `${inSeconds(a)}${dash && b ? `–${inSeconds(b)}` : ""} s`);
}

/** Every string in a value (a stored result), in a reader's words; numbers, flags and structure unchanged. */
export function forDisplay<T>(v: T): T {
  if (typeof v === "string") return plainWords(v) as T;
  if (Array.isArray(v)) return v.map(forDisplay) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, forDisplay(x)])) as T;
  return v;
}
