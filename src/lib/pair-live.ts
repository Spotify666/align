"use client";
// A pairing while its page is open: the connection, the beat, this phone's own clips, and the second
// phone's result on its way to the first, which checks that the two clips show the same ball (the
// batter's movement or the sound must line up) before putting both angles together. What it all means is worked
// out in pair-state.ts; what it looks like is in components/capture/dual/pair-session.tsx.

import { decodeTracks, encodeTracks } from "@/engine/tracks-codec";
import { clipSincePairing, fromBase64, readResult, Reassembler, RESEND_EVERY_MS, resultMessage, toPieces, unpackSound, type PairMessage, type Why } from "./pair";
import { openTransport, type PairTransport } from "./pair-channel";
import { analyze } from "@/engine/analyze";
import { askedAs, sharedShot } from "@/engine/identify";
import { pairOutcome } from "./pair-decide";
import { keepPairing, keepSound, keptPairing, soundOf, tellPairing } from "./pair-kept";
import * as pair from "./pair-state";
import type { Pairing, Phone, Seen, Step } from "./pair-state";
import { getAnalysis, getTracks, listAnalyses, saveAnalysis, updateAnalysis, type StoredAnalysis } from "./store";

const OTHERS = "two-phones"; // the tag on a result that came from the other phone

export interface PairView extends Seen {
  kept: Pairing;
  /** This phone's own connection. */
  line: "connecting" | "open" | "lost";
  /** This phone's newest checked clips, and the one of this ball. */
  clips: StoredAnalysis[];
  clip: StoredAnalysis | null;
  /** Something the person has to know: what went wrong and what to do. */
  trouble: string | null;
}

export type LivePairing = ReturnType<typeof livePairing>;

export function livePairing(first: Pairing) {
  let phone: Phone = { kept: first, link: pair.unheard() };
  let transport: PairTransport | null = null;
  let line: PairView["line"] = "connecting";
  let clips: StoredAnalysis[] = [];
  let trouble: string | null = null;
  let pieces = new Reassembler();
  /** Second phone: when the result last went, and whether it is going now. First phone: the two being compared. */
  let sentAt = 0;
  let going = false;
  let comparing = "";
  /** This opening of the page: what an earlier one still hears isn't listened to. */
  let visit: object | null = null;
  const listeners = new Set<() => void>();
  let view = look();

  function look(): PairView {
    return { ...pair.seen(phone, Date.now()), kept: phone.kept, line, clips, clip: clips.find((c) => c.id === phone.kept.clip) ?? null, trouble };
  }
  const draw = () => {
    const next = look();
    if ((Object.keys(next) as (keyof PairView)[]).every((k) => Object.is(next[k], view[k]))) return;
    view = next;
    listeners.forEach((l) => l());
  };
  const now = () => Date.now();
  /** When the pairing was last kept, which is what keeps it from being over (pair-kept.ts). */
  let keptAt = 0;
  /** What is said on leaving the page: that it is for a while, that the pairing is over, or nothing. */
  let parting: "away" | "bye" | null = "away";
  const keep = () => {
    keptAt = now();
    keepPairing(phone.kept);
  };
  const set = (next: Phone) => {
    const changed = next.kept !== phone.kept;
    phone = next;
    if (changed) keep();
    draw();
  };
  const step = ({ phone: next, say, ended }: Step) => {
    set(next);
    for (const m of say) void transport?.send(m);
    if (!ended) return;
    parting = null;
    keepPairing(null, true);
  };

  // ---------- The second phone's result ----------

  /** Second phone: sends its result; while the first phone isn't there, it waits to be (tick). */
  async function send() {
    const id = phone.kept.clip;
    if (!id || going) return;
    going = true;
    trouble = null;
    set(pair.sending(phone, id));
    if (pair.hears(phone, now()))
      try {
        const [a, tracks] = await Promise.all([getAnalysis(id), getTracks(id)]);
        const text = JSON.stringify(resultMessage(a!, tracks!, soundOf(id))); // gone from this phone: throws, and is said
        for (const p of toPieces(phone.kept.me, phone.kept.ball, text)) if (!(await transport?.send(p))) break;
        sentAt = now();
      } catch {
        trouble = "This phone couldn't read its own result. Check the clip again.";
        set({ ...phone, kept: pair.chooseClip(phone.kept, null) });
      }
    going = false;
  }

  /** First phone: a piece of the other's result; once it is whole, it is kept here and compared. */
  async function piece(m: Extract<PairMessage, { t: "piece" }>) {
    const ofThisBall = () => phone.kept.host && phone.kept.ball === m.ball; // not of one both have left behind
    const text = ofThisBall() ? pieces.add(m) : null;
    if (!text) return;
    const r = readResult(text);
    if (!r) {
      trouble = "Aline couldn't read the other phone's result, so it wasn't kept. Reload this page on both phones.";
      return draw();
    }
    const payload = r.payload as StoredAnalysis["payload"];
    const had = await getAnalysis(r.id).catch(() => undefined);
    const anew = had?.payload.result_hash !== payload.result_hash;
    // Never over a report of this phone's own.
    if (anew && (!had || had.tags.includes(OTHERS)))
      await saveAnalysis({ id: r.id, createdAt: new Date().toISOString(), recordedAt: r.recordedAt, payload, title: r.title || "Other angle", notes: "", tags: [OTHERS], representative: false, cloud: null }, fromBase64(r.tracks), {});
    keepSound(r.id, r.sound);
    if (!ofThisBall()) return;
    trouble = null;
    step(pair.arrived(phone, r.id, anew, now()));
    void compare();
  }

  /** First phone, with both results: the same ball, or not. */
  async function compare() {
    const { host, clip, incoming, outcome } = phone.kept;
    const both = () => `${phone.kept.clip} ${phone.kept.incoming}`;
    const these = both();
    if (!host || !clip || !incoming || outcome || comparing === these) return;
    comparing = these;
    let found: { is: "same" | "apart"; why?: Why };
    try {
      const [own, other] = await Promise.all(
        [clip, incoming].map(async (id) => {
          const [a, tracks] = await Promise.all([getAnalysis(id), getTracks(id)]);
          const sound = soundOf(id);
          return { stored: a!, sound: sound ? unpackSound(sound) : null, payload: a!.payload, obs: await decodeTracks(tracks!) }; // gone from this phone: throws, and is said
        }),
      );
      const r = pairOutcome(own!, other!);
      // Neither was named by the batter: the angle that is sure names the shot for the one that couldn't tell.
      const shot = r.together && own!.stored.session?.intended === null ? sharedShot(own!.payload, other!.payload) : null;
      for (const x of shot ? [own!, other!] : [])
        if ((x.payload.requested_shot ?? "front_foot_defence") !== shot && !x.stored.cloud) {
          const obs = askedAs(x.obs, shot!);
          await saveAnalysis({ ...x.stored, payload: analyze(obs, { analysisId: x.stored.id, createdAt: x.stored.createdAt }) }, await encodeTracks(obs), {});
        }
      if (r.together) await Promise.all([updateAnalysis(clip, { otherAngle: incoming }), updateAnalysis(incoming, { otherAngle: clip })]);
      found = r.together ? { is: "same" } : { is: "apart", why: r.why };
    } catch {
      found = { is: "apart", why: "unreadable" };
    }
    comparing = "";
    // Another clip was chosen, or another ball begun, while these two were being compared.
    if (both() === these) step(pair.decided(phone, found, now()));
    else void compare();
  }

  // ---------- This phone's own clips ----------

  /** The newest six that were checked here. Once the ball is filmed, the one checked since it was begun is offered. */
  async function refresh() {
    const all = await listAnalyses().catch(() => null);
    if (!all) return;
    const own = all.filter((a) => !a.tags.includes(OTHERS) && a.payload.mode !== "posture_screen").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const { clip, since, filmed, startAt } = phone.kept;
    const chosen = own.find((a) => a.id === clip);
    clips = [...own.slice(0, 6), ...(chosen && own.indexOf(chosen) >= 6 ? [chosen] : [])];
    set({ ...phone, kept: pair.chooseClip(phone.kept, chosen?.id ?? ((filmed || startAt !== null) && clipSincePairing(own, since) ? clipSincePairing(own, since) : null)) });
    void compare();
  }

  // ---------- Time, and the phone being put away and taken out again ----------

  function tick() {
    const t = now();
    const there = pair.hears(phone, t);
    if (there && t - keptAt > 60_000) keep();
    if (!keptPairing()) return void ((parting = null), tellPairing());
    step(pair.beat(phone, t));
    // The first phone was away, or a piece was lost: again, until it says it has it.
    const { host, sent, clip, outcome } = phone.kept;
    if (!host && sent && sent === clip && !outcome && there && t - sentAt > RESEND_EVERY_MS) void send();
    draw();
  }

  /** The page is open; call what it returns on leaving it. */
  function open() {
    const here = (visit = {});
    const t = openTransport(
      phone.kept.code,
      (m) => {
        if (visit !== here) return;
        if (m.t === "piece" && m.from === phone.kept.peer) void piece(m);
        step(pair.hear(phone, m, now()));
      },
      (s) => {
        if (visit !== here) return;
        line = s;
        set(pair.connected(phone, s === "open", now()));
        if (s === "open") tick();
      },
    );
    transport = t;
    const timer = setInterval(tick, 250);
    const turned = () => {
      const away = document.visibilityState === "hidden";
      if (!away) t.wake();
      const { phone: next, say } = pair.hidden(phone, away, now());
      set(next);
      // Back on the screen, the connection may only look open: the first thing said shows whether it is.
      for (const m of say) void t.send(m, away ? undefined : 2500);
      if (!away) void refresh();
    };
    const restored = (e: PageTransitionEvent) => e.persisted && turned();
    document.addEventListener("visibilitychange", turned);
    window.addEventListener("pageshow", restored);
    window.addEventListener("online", turned);
    window.addEventListener("offline", t.lost);
    phone = pair.hidden(phone, document.visibilityState === "hidden", now()).phone;
    void refresh();
    return () => {
      visit = null;
      transport = null;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", turned);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("online", turned);
      window.removeEventListener("offline", t.lost);
      line = "connecting";
      pieces = new Reassembler();
      t.close(parting === "bye" ? { t: "bye", from: phone.kept.me } : parting === "away" ? pair.hidden(phone, true, now()).say[0] : undefined);
    };
  }

  return {
    open,
    view: () => view,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    letIn: () => step(pair.letIn(phone, now())),
    turnAway: () => step(pair.turnAway(phone)),
    askAgain: (me: string) => set(pair.askAgain(phone, me)),
    start: () => step(pair.countDown(phone, now())),
    alreadyFilmed: () => step(pair.haveFilmed(phone, now())),
    another: () => step(pair.anotherBall(phone, now())),
    choose: (id: string) => {
      trouble = null;
      set({ ...phone, kept: pair.chooseClip(phone.kept, id || null) });
      void compare();
    },
    send: () => void send(),
    end: () => {
      parting = "bye";
      keepPairing(null);
    },
  };
}
