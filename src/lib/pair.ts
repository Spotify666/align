// Two phones filming one ball (Batch 7). The owner's decision (2026-11-14): "pass-through
// only". The phones pair with a short code; the start signal, the clock checks and the second
// phone's result go through the server and are never stored. Never video, never pictures.
//
// This file is the protocol, kept free of any network so it can be tested: the codes, the
// messages, what a result message may carry, the clock offset between the phones, and cutting
// a long message into pieces a broadcast can carry. What a phone does with a message is in
// pair-state.ts.

export const PAIR_PROTOCOL = "aline.pair/2";

/** No 0/O, 1/I/L: a code read aloud across a net can't be misheard. */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;
/** A pairing is over this long after it was last used; after that its code joins nothing. */
export const SESSION_MINUTES = 30;
/** The countdown before recording, from the moment the first phone taps Start. */
export const COUNTDOWN_S = 5;

export type Role = "side" | "front";
export const ROLE_NAME: Record<Role, string> = { side: "From the side", front: "From the bowler's end" };
export const otherRole = (r: Role): Role => (r === "side" ? "front" : "side");

export function newCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  // Rejection sampling: every letter equally likely.
  const out: string[] = [];
  while (out.length < CODE_LENGTH) {
    for (const b of random(CODE_LENGTH * 2)) {
      if (b < 256 - (256 % CODE_ALPHABET.length) && out.length < CODE_LENGTH) out.push(CODE_ALPHABET[b % CODE_ALPHABET.length]!);
    }
  }
  return out.join("");
}

/** A code as typed: upper case, without spaces or dashes; null when it can't be one. */
export function cleanCode(typed: string): string | null {
  const c = typed.toUpperCase().replace(/[\s-]/g, "");
  return c.length === CODE_LENGTH && [...c].every((ch) => CODE_ALPHABET.includes(ch)) ? c : null;
}

/** What is wrong with a code once it is long enough to be one, in words; null while it may still be right. */
export function codeTrouble(typed: string): string | null {
  const c = typed.toUpperCase().replace(/[\s-]/g, "");
  if ([...c].some((ch) => !CODE_ALPHABET.includes(ch))) return "A code has no 0, 1, I, L or O in it. Look at the first phone again.";
  return c.length > CODE_LENGTH ? `A code is ${CODE_LENGTH} letters and numbers.` : null;
}

// ---------- Messages ----------

/** What one phone's result carries to the other: numbers only (declared on the screen). */
export interface ResultMessage {
  t: "result";
  /** The analysis id on the sending phone, so a resend replaces rather than duplicates. */
  id: string;
  title: string;
  recordedAt: string;
  /** Aline's result for this clip (`align.analysis/1`). */
  payload: unknown;
  /** The tracked body points, encoded (`tracks-codec`), base64. */
  tracks: string;
  /** How sharply the clip's sound rises, over time (`packSound`): enough to line two clips up, never the sound itself. */
  sound?: string;
}

/** Why two clips stay two reports. Said as a word between the phones; each phone has its own sentence for it. */
export type Why = "same_place" | "unknown_place" | "no_shot" | "movement" | "unreadable";

/** What came of the second phone's result: on its way, safe on the first phone, the same ball, or two reports. */
export type ResultState = { id: string; is: "sent" | "kept" | "same" | "apart"; why?: Why };

/**
 * Where a phone is. Every beat carries it, so nothing hangs on one message getting through: a phone
 * that was locked, out of reach or away checking its clip catches up with the next one it hears.
 */
export interface Where {
  /** Which ball of this pairing (1, 2, …). The higher number is the one both phones are on. */
  ball: number;
  /** This ball's "Record now", by the first phone's clock. */
  startAt: number | null;
  /** The ball has been filmed. */
  filmed: boolean;
  /** The second phone's result for this ball. */
  result: ResultState | null;
  /** This phone isn't on the page, or its screen is off: it is filming, checking its clip or put away. */
  away?: true;
}

export type PairMessage =
  /** The second phone looking for the one with the code, and the first phone's answer to it. */
  | { t: "hello"; from: string; role: Role; protocol: string; host: boolean }
  /** The first phone lets one second phone in; every other phone's messages are ignored from then on. */
  | { t: "accept"; from: string; peer: string }
  /** It said no, or it is joined with another phone. */
  | { t: "refuse"; from: string; peer: string; why: "no" | "taken" }
  /** The beat between two joined phones, and its answer: where each is, and the first phone's clock. */
  | { t: "ping"; from: string; sentAt: number; at: Where }
  | { t: "pong"; from: string; sentAt: number; receivedAt: number; at: Where }
  | { t: "piece"; from: string; ball: number; msg: string; index: number; count: number; data: string }
  | { t: "bye"; from: string };

/** What arrived, if it is a message a phone could have sent; the channel passes on whatever it is given. */
export function readMessage(m: unknown): PairMessage | null {
  const o = m as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || typeof o.from !== "string") return null;
  const is = (kind: string, ...keys: string[]) => keys.every((k) => typeof o[k] === kind);
  const at = o.at as Record<string, unknown> | undefined;
  const ok =
    o.t === "hello" ? is("string", "protocol") && is("boolean", "host")
    : o.t === "accept" || o.t === "refuse" ? is("string", "peer")
    : o.t === "ping" || o.t === "pong" ? is("number", "sentAt") && !!at && typeof at.ball === "number" && (o.t === "ping" || is("number", "receivedAt"))
    : o.t === "piece" ? is("number", "ball", "index", "count") && is("string", "msg", "data")
    : o.t === "bye";
  return ok ? (m as PairMessage) : null;
}

/** Exactly what a result message may hold. Anything else (a video, a picture, a file) is never sent. */
export const RESULT_KEYS = ["t", "id", "title", "recordedAt", "payload", "tracks", "sound"] as const;

export function resultMessage(a: { id: string; title: string; recordedAt: string; payload: unknown }, tracks: Uint8Array, sound: string | null = null): ResultMessage {
  return { t: "result", id: a.id, title: a.title.slice(0, 120), recordedAt: a.recordedAt, payload: a.payload, tracks: toBase64(tracks), ...(sound ? { sound } : {}) };
}

/** A clip's sound envelope (engine/same-ball.ts) as one small number for each hundredth of a second. */
const SOUND_STEPS = 25;
export const packSound = (envelope: Float32Array): string => toBase64(Uint8Array.from(envelope, (v) => Math.min(255, Math.round(v * SOUND_STEPS))));
export const unpackSound = (packed: string): Float32Array => Float32Array.from(fromBase64(packed), (v) => v / SOUND_STEPS);

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/**
 * Two digits both phones show once paired, the same on both (they come from both phones' own
 * ids): if they differ, a stranger joined with a guessed code, and the pairing is refused.
 */
export function pairCheck(a: string, b: string): string {
  return String(digest([a, b].sort().join("|")) % 100).padStart(2, "0");
}
/** A short number for a text: the same text, the same number (FNV-1a). */
function digest(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
}

// ---------- Long messages in pieces ----------

/** Well under a broadcast's message limit, whatever the plan. */
export const PIECE_CHARS = 48_000;

/** The same text is the same message, so sending it again fills in whatever was lost the first time. */
export function toPieces(from: string, ball: number, text: string, size = PIECE_CHARS): Extract<PairMessage, { t: "piece" }>[] {
  const count = Math.max(1, Math.ceil(text.length / size));
  const msg = `${digest(text)}.${text.length}`;
  return Array.from({ length: count }, (_, index) => ({ t: "piece" as const, from, ball, msg, index, count, data: text.slice(index * size, (index + 1) * size) }));
}

/** Collects pieces; gives the whole text once every piece of a message has arrived (in any order, repeats ignored). */
export class Reassembler {
  private parts = new Map<string, { count: number; got: Map<number, string> }>();
  add(p: Extract<PairMessage, { t: "piece" }>): string | null {
    if (p.count < 1 || p.count > 500 || p.index < 0 || p.index >= p.count) return null;
    const m = this.parts.get(p.msg) ?? { count: p.count, got: new Map<number, string>() };
    if (m.count !== p.count) return null;
    m.got.set(p.index, p.data);
    this.parts.set(p.msg, m);
    if (m.got.size < m.count) return null;
    this.parts.delete(p.msg);
    return Array.from({ length: m.count }, (_, i) => m.got.get(i)!).join("");
  }
}

/** A result message read back, or null when it isn't one or carries anything undeclared. */
export function readResult(text: string): ResultMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  if (o.t !== "result") return null;
  if (Object.keys(o).some((k) => !(RESULT_KEYS as readonly string[]).includes(k))) return null;
  if (typeof o.id !== "string" || typeof o.title !== "string" || typeof o.recordedAt !== "string" || typeof o.tracks !== "string" || !o.payload || typeof o.payload !== "object") return null;
  if (o.sound !== undefined && typeof o.sound !== "string") return null;
  return o as unknown as ResultMessage;
}

// ---------- The clock between the phones ----------

export interface ClockSample {
  /** When the ping left this phone, by this phone's clock (ms). */
  sentAt: number;
  /** When the other phone received it, by its clock (ms). */
  remoteAt: number;
  /** When the pong came back, by this phone's clock (ms). */
  backAt: number;
}

export interface ClockOffset {
  /** Add to this phone's clock to get the other phone's (ms). */
  offsetMs: number;
  /** How sure: half the quickest round trip (ms). The countdowns agree to within this. */
  uncertaintyMs: number;
  samples: number;
}

/**
 * The other phone's clock relative to this one, from ping-pong samples: the sample with the
 * quickest round trip, assuming the way there took as long as the way back. Null without samples.
 */
export function clockOffset(samples: ClockSample[]): ClockOffset | null {
  const ok = samples.filter((s) => s.backAt >= s.sentAt);
  if (!ok.length) return null;
  const best = ok.reduce((a, b) => (b.backAt - b.sentAt < a.backAt - a.sentAt ? b : a));
  const rtt = best.backAt - best.sentAt;
  return { offsetMs: best.remoteAt - (best.sentAt + rtt / 2), uncertaintyMs: rtt / 2, samples: ok.length };
}

/**
 * The clip a phone offers by default: its newest one checked since this pairing started. An older
 * clip (another session's ball) is never chosen for the batter: it would be compared with the
 * other phone's clip and read as "not the same ball". None yet: "" (the batter checks theirs first).
 */
export function clipSincePairing(own: ReadonlyArray<{ id: string; createdAt: string }>, startedAt: number): string {
  const since = own.filter((a) => Date.parse(a.createdAt) >= startedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return since[0]?.id ?? "";
}

/** The second phone sends its result again while the first hasn't said it has it, at most this often. */
export const RESEND_EVERY_MS = 10_000;
