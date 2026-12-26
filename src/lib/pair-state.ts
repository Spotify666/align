// What one phone of a pair knows, and how that changes: with what it hears, as time passes, and with
// what the person presses. No network, no storage and no clock of its own, so two of these can be run
// against each other in a test over a connection that loses messages, sleeps and reloads
// (tests/pair-state.test.ts).
//
// The rule that makes it hold: nothing is said only once. Every beat carries where this phone is
// (which ball, when to record, what came of the other's result), so a message lost on the way is made
// good by the next one, and a phone that was locked, or away checking its clip, catches up by itself.

import { clockOffset, COUNTDOWN_S, otherRole, pairCheck, PAIR_PROTOCOL, type ClockSample, type PairMessage, type ResultState, type Role, type Where, type Why } from "./pair";

/** Kept on the phone, so a reload, a locked screen or ten minutes spent checking the clip changes nothing. */
export interface Pairing {
  code: string;
  /** This phone's own name in the pairing: made up, new for each one. */
  me: string;
  /** The first phone showed the code. It lets the other in, starts the countdown and puts the two results together. */
  host: boolean;
  /** Where this phone films from. The second phone takes the place the first one didn't. */
  role: Role;
  /** The phone it is joined with. */
  peer: string | null;
  /** Second phone: how far the first phone's clock is ahead of its own (ms), as last worked out. */
  ahead: number | null;
  ball: number;
  /** When this ball was begun, by this phone's clock: a clip checked before then isn't of it. */
  since: number;
  /** This ball's "Record now", by the first phone's clock. */
  startAt: number | null;
  filmed: boolean;
  /** This phone's clip of the ball. */
  clip: string | null;
  /** Second phone: the clip whose result it sent. First phone: the result that arrived. */
  sent: string | null;
  incoming: string | null;
  /** What came of it. */
  outcome: { is: "kept" | "same" | "apart"; why?: Why } | null;
}

/** What this phone has heard since the page opened. Gone with the page, and soon known again. */
export interface Link {
  /** When this phone's connection opened, and when it last said something of its own accord. */
  open: number | null;
  said: number;
  /** This phone's page isn't on the screen. */
  hidden: boolean;
  /** When the joined phone was last heard, and where it said it was. */
  heard: number | null;
  theirs: Where | null;
  /** First phone: the one asking to join. Second phone: the one that answers to the code. */
  other: { id: string; heard: number } | null;
  /** First phone: those it said no to. Second phone: why it isn't in. */
  no: string[];
  refused: "no" | "taken" | null;
  /** A phone here has another version of Aline, and the two can't talk. */
  version: boolean;
  /** Beats the other phone answered, for its clock. */
  samples: ClockSample[];
}

export interface Phone {
  kept: Pairing;
  link: Link;
}

export interface Step {
  phone: Phone;
  say: PairMessage[];
  /** The other phone ended the pairing. */
  ended?: true;
}

/** Two beats missed, and a little: the other phone isn't answering. */
export const SILENT_MS = 11_000;
const BEAT_MS = 5_000;
/** Looking for the phone with the code. */
const HELLO_MS = 2_000;
/** The other phone is here and doesn't know yet where this one is. */
const AGAIN_MS = 1_000;
/** The first beats come quickly, to learn the first phone's clock. */
const QUICK_MS = 700;
const QUICK = 8;
/** A code nobody has answered to for this long is probably mistyped. */
const NOBODY_MS = 8_000;
/** "Record now" stays up this long; then the clips are the next thing. */
const RECORD_NOW_S = 15;
/** Countdowns this far apart are worth saying (ms). */
const SLOW_MS = 500;

export const begin = (code: string, host: boolean, role: Role, me: string, now: number): Pairing => ({
  code, me, host, role, peer: null, ahead: null, ball: 1, since: now, startAt: null, filmed: false, clip: null, sent: null, incoming: null, outcome: null,
});
export const unheard = (): Link => ({ open: null, said: 0, hidden: false, heard: null, theirs: null, other: null, no: [], refused: null, version: false, samples: [] });

const resultOf = (k: Pairing): ResultState | null => {
  const id = k.host ? k.incoming : k.sent;
  return id ? { id, ...(k.outcome ?? { is: k.host ? "kept" : "sent" }) } : null;
};
const whereIs = ({ kept: k, link }: Phone): Where => ({ ball: k.ball, startAt: k.startAt, filmed: k.filmed, result: resultOf(k), ...(link.hidden ? { away: true as const } : {}) });

const hello = (k: Pairing): PairMessage => ({ t: "hello", from: k.me, role: k.role, protocol: PAIR_PROTOCOL, host: k.host });
const keep = (phone: Phone, change: Partial<Pairing>): Phone => ({ ...phone, kept: { ...phone.kept, ...change } });
const note = (phone: Phone, change: Partial<Link>): Phone => ({ ...phone, link: { ...phone.link, ...change } });
const still = (phone: Phone): Step => ({ phone, say: [] });
const speak = (phone: Phone, m: PairMessage, now: number): Step => ({ phone: note(phone, { said: now }), say: [m] });
/** A beat: where this phone is, and a question the other one answers. */
export const ask = (phone: Phone, now: number): Step => speak(phone, { t: "ping", from: phone.kept.me, sentAt: now, at: whereIs(phone) }, now);

/** The joined phone answers, and is on this page too. */
export const hears = ({ kept, link }: Phone, now: number) => !!kept.peer && link.heard !== null && !link.theirs?.away && now - link.heard < SILENT_MS;

/** Another ball: the last one's clip and answer aren't of this one. */
const nextBall = (k: Pairing, ball: number, now: number): Pairing => ({ ...k, ball, since: now, startAt: null, filmed: false, clip: null, sent: null, incoming: null, outcome: null });

/** Takes in where the other phone is. The higher ball wins; the countdown and the answer are the first phone's to give. */
function adopt(k: Pairing, at: Where, now: number): Pairing {
  if (at.ball > k.ball) k = nextBall(k, at.ball, now);
  if (at.ball < k.ball) return k;
  if (at.filmed && !k.filmed) k = { ...k, filmed: true };
  if (k.host) return k;
  if (at.startAt !== null && at.startAt !== k.startAt) k = { ...k, startAt: at.startAt, since: now };
  const r = at.result;
  // An answer already given isn't taken back while the first phone works it out again.
  if (r && r.id === k.sent && r.is !== "sent" && !(r.is === "kept" && k.outcome) && (r.is !== k.outcome?.is || r.why !== k.outcome.why)) k = { ...k, outcome: { is: r.is, ...(r.why ? { why: r.why } : {}) } };
  return k;
}

/** Something this phone knows hasn't reached the other yet. */
function behind({ kept: k, link: { theirs: t } }: Phone): boolean {
  if (!t || t.ball < k.ball || (k.filmed && !t.filmed)) return true;
  if (!k.host) return false;
  const [mine, theirs] = [resultOf(k), t.result];
  const answered = !mine || theirs?.id !== mine.id || (mine.is === "kept" ? theirs.is !== "sent" : theirs.is === mine.is);
  return (k.startAt !== null && t.startAt !== k.startAt) || !answered;
}

/** A message arrives. */
export function hear(phone: Phone, m: PairMessage, now: number): Step {
  const { kept: k, link } = phone;
  if (m.from === k.me) return still(phone);
  const joined = k.peer === m.from;

  if (m.t === "hello") {
    if (m.host === k.host) return still(phone); // another first phone, or another second one
    if (m.protocol !== PAIR_PROTOCOL) return still(note(phone, { version: true }));
    const other = { id: m.from, heard: now };
    if (!k.host) return k.peer ? still(phone) : still(keep(note(phone, { other, refused: null, version: false }), { role: otherRole(m.role) }));
    // It missed being let in: said again.
    if (joined) return { phone: note(phone, { heard: now }), say: [{ t: "accept", from: k.me, peer: m.from }] };
    if (hears(phone, now)) return { phone, say: [{ t: "refuse", from: k.me, peer: m.from, why: "taken" }] };
    if (link.no.includes(m.from)) return { phone, say: [{ t: "refuse", from: k.me, peer: m.from, why: "no" }] };
    // The phone that asked first is the one asked about until it is answered or goes quiet: the
    // number on the screen must not change while someone is comparing it.
    const first = link.other && link.other.id !== m.from && now - link.other.heard < SILENT_MS ? link.other : other;
    return { phone: note(phone, { other: first, version: false }), say: [hello(k)] };
  }

  if (m.t === "accept" || m.t === "refuse") {
    if (k.host || m.peer !== k.me || (k.peer && !joined)) return still(phone);
    if (m.t === "refuse") return still(keep(note(phone, { refused: m.why, other: null, theirs: null, heard: null }), { peer: null }));
    const inside = note(phone, { heard: now, refused: null, other: null });
    return joined ? still(inside) : ask(keep(inside, { peer: m.from }), now);
  }

  if (!joined) {
    if (m.t === "bye" && link.other?.id === m.from) return still(note(phone, { other: null }));
    // A phone this one was joined with before another took its place.
    if (k.host && k.peer && m.t === "ping") return { phone, say: [{ t: "refuse", from: k.me, peer: m.from, why: "taken" }] };
    return still(phone);
  }

  // From here on, only the joined phone is heard.
  if (m.t === "bye") return { phone, say: [], ended: true };
  if (m.t === "piece") return still(note(phone, { heard: now }));
  const samples = m.t === "pong" ? [...link.samples.slice(-19), { sentAt: m.sentAt, remoteAt: m.receivedAt, backAt: now }] : link.samples;
  // Its clock, from the beats it answered; until one is, the latest it can be from what arrived unasked.
  const ahead = k.host ? null : (clockOffset(samples)?.offsetMs ?? Math.max(k.ahead ?? -Infinity, m.sentAt - now));
  const met = adopt(ahead === k.ahead ? k : { ...k, ahead }, m.at, now);
  const next: Phone = { kept: met, link: { ...link, heard: now, theirs: m.at, samples } };
  return m.t === "pong" ? still(next) : { phone: next, say: [{ t: "pong", from: k.me, sentAt: m.sentAt, receivedAt: now, at: whereIs(next) }] };
}

/** Time passes: what, if anything, is due to be said now. */
export function beat(phone: Phone, now: number): Step {
  const { kept: k, link } = phone;
  if (link.open === null) return still(phone);
  const quiet = now - link.said;
  if (!k.peer) {
    if (k.host || link.refused === "no") return still(phone);
    return quiet >= (link.refused ? BEAT_MS : HELLO_MS) ? speak(phone, hello(k), now) : still(phone);
  }
  // The second phone keeps the beat; the first only answers it, unless it has something to tell or hears nothing.
  const every = !hears(phone, now) ? BEAT_MS : behind(phone) ? AGAIN_MS : k.host ? Infinity : link.samples.length < QUICK ? QUICK_MS : BEAT_MS;
  return quiet >= every ? ask(phone, now) : still(phone);
}

/** This phone's connection opened or closed. */
export const connected = (phone: Phone, open: boolean, now: number): Phone => note(phone, { open: open ? now : null, said: 0 });
/** This phone's page went off the screen, or came back: the other one is told. */
export function hidden(phone: Phone, yes: boolean, now: number): Step {
  const next = note(phone, { hidden: yes });
  return phone.kept.peer ? ask(next, now) : still(next);
}

// ---------- What the person presses ----------

/** First phone: yes, it shows the same number. */
export function letIn(phone: Phone, now: number): Step {
  const { kept: k, link } = phone;
  if (!k.host || !link.other) return still(phone);
  const peer = link.other.id;
  return { phone: keep(note(phone, { other: null, heard: now, theirs: null, samples: [] }), { peer }), say: [{ t: "accept", from: k.me, peer }] };
}
/** First phone: no. That phone is told, and isn't asked about again. */
export function turnAway(phone: Phone): Step {
  const { kept: k, link } = phone;
  if (!link.other) return still(phone);
  return { phone: note(phone, { other: null, no: [...link.no, link.other.id] }), say: [{ t: "refuse", from: k.me, peer: link.other.id, why: "no" }] };
}
/** Second phone, turned away by mistake: it asks again, as a phone the first one hasn't met. */
export const askAgain = (phone: Phone, me: string): Phone => keep(note(phone, { refused: null, other: null, said: 0 }), { me, peer: null });
/** First phone: both count down from now. */
export const countDown = (phone: Phone, now: number): Step => (phone.kept.host && hears(phone, now) ? ask(keep(phone, { startAt: now + COUNTDOWN_S * 1000, since: now }), now) : still(phone));
/** Either phone: this ball has been filmed. */
export const haveFilmed = (phone: Phone, now: number): Step => ask(keep(phone, { filmed: true }), now);
/** Either phone: film it again, or the next ball. The other phone goes along. */
export const anotherBall = (phone: Phone, now: number): Step => ask({ ...phone, kept: nextBall(phone.kept, phone.kept.ball + 1, now) }, now);
/** This phone's clip of the ball. Another clip is another question, so the last answer goes. */
export const chooseClip = (k: Pairing, clip: string | null): Pairing => (clip === k.clip ? k : { ...k, clip, filmed: k.filmed || !!clip, outcome: k.host || k.sent !== clip ? null : k.outcome, sent: k.sent === clip ? k.sent : null });
/** Second phone: its result is on its way. */
export const sending = (phone: Phone, clip: string): Phone => (phone.kept.sent === clip ? phone : keep(phone, { sent: clip, outcome: null }));
/** First phone: the other's result is safe here. `anew`: it isn't the one that was here before. */
export const arrived = (phone: Phone, id: string, anew: boolean, now: number): Step => ask(anew || phone.kept.incoming !== id ? keep(phone, { incoming: id, outcome: null }) : phone, now);
/** First phone: what came of the two. */
export const decided = (phone: Phone, outcome: { is: "same" | "apart"; why?: Why }, now: number): Step => ask(keep(phone, { outcome }), now);

// ---------- What the screens show ----------

export type Stage = "join" | "film" | "count" | "record" | "clip" | "done";

/** Everything the screens need, worked out in one place. Whole seconds and yes or no, so it changes only when a screen would. */
export interface Seen {
  stage: Stage;
  /** Whole seconds to "Record now". */
  left: number;
  /** The joined phone answers and is on this page; or it said it was leaving it for a while. */
  there: boolean;
  away: boolean;
  /**
   * The number both phones show before anyone says yes, so that a stranger who guessed the code is
   * seen. On the first phone: another phone asks to join. On the second: the one with the code answers.
   */
  check: string | null;
  /** Second phone: nobody has answered to the code, for long enough to doubt it; or the first phone said no. */
  nobody: boolean;
  refused: "no" | "taken" | null;
  version: boolean;
  /** First phone, counting down: the other one has it too. */
  told: boolean;
  /** Second phone: the connection is so slow that the countdowns may be apart. */
  slow: boolean;
}

export function seen(phone: Phone, now: number): Seen {
  const { kept: k, link } = phone;
  const there = hears(phone, now);
  const other = !there && link.other && now - link.other.heard < SILENT_MS ? link.other : null;
  const left = k.startAt === null ? -Infinity : (k.startAt - (k.ahead ?? 0) - now) / 1000;
  const stage: Stage = !k.peer || other ? "join" : left > 0 ? "count" : k.outcome?.is === "same" ? "done" : k.filmed || left <= -RECORD_NOW_S && k.startAt !== null ? "clip" : k.startAt !== null ? "record" : "film";
  return {
    stage,
    left: Math.max(0, Math.ceil(left)),
    there,
    away: !!k.peer && !!link.theirs?.away,
    check: other ? pairCheck(k.me, other.id) : null,
    nobody: !k.host && !k.peer && !other && !link.refused && link.open !== null && now - link.open > NOBODY_MS,
    refused: k.peer ? null : link.refused,
    version: link.version && !k.peer && !other,
    told: k.startAt === null || link.theirs?.startAt === k.startAt,
    slow: !k.host && (clockOffset(link.samples)?.uncertaintyMs ?? 0) > SLOW_MS,
  };
}
