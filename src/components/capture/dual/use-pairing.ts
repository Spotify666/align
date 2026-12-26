"use client";
// Two phones, one ball: what happens between the phones (the screens are in pair-session.tsx).
// The first phone accepts the second (both show the same check number), the phones agree on the
// time, and the first phone starts a countdown that both show at once. Each phone checks its own
// clip in Aline. The second phone then sends its result to the first, which checks that the two
// clips show the same ball (the batter's movement must line up) before putting both angles
// together. Nothing is stored on the server, and no video or picture ever leaves a phone.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { decodeTracks } from "@/engine/tracks-codec";
import { pairOutcome } from "@/lib/pair-decide";
import { getAnalysis, getTracks, listAnalyses, saveAnalysis, updateAnalysis, type StoredAnalysis } from "@/lib/store";
import { openTransport, type PairTransport } from "@/lib/pair-channel";
import {
  clockOffset,
  clipSincePairing,
  COUNTDOWN_S,
  fromBase64,
  pairCheck,
  PAIR_PROTOCOL,
  readResult,
  Reassembler,
  RESEND_EVERY_MS,
  resultMessage,
  SESSION_MINUTES,
  toPieces,
  type ClockOffset,
  type ClockSample,
  type PairMessage,
  type Role,
} from "@/lib/pair";

export interface Session {
  code: string;
  me: string;
  host: boolean;
  role: Role;
  startedAt: number;
  /** The phone this one is paired with, kept so that leaving to check a clip and coming back keeps the pairing. */
  peer?: string;
  /** The ball has been filmed (or a countdown for it started): the next thing is to check the clips. */
  filmed?: boolean;
  /** When this ball was begun, once another one was filmed in the same pairing: earlier clips are not of it. */
  since?: number;
}

const KEY = "aline.pair";
const loadSession = (): Session | null => {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Session | null;
    return s && Date.now() - s.startedAt < SESSION_MINUTES * 60_000 ? s : null;
  } catch {
    return null;
  }
};
// The session lives in this tab's storage, so leaving to check a clip and coming back keeps it.
let memory: string | null = null;
const listeners = new Set<() => void>();
export const saveSession = (s: Session | null) => {
  memory = s ? JSON.stringify(s) : null;
  try {
    if (s) sessionStorage.setItem(KEY, memory!);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* private mode: the session lasts as long as the page */
  }
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => {
  try {
    return sessionStorage.getItem(KEY) ?? memory ?? "";
  } catch {
    return memory ?? "";
  }
};
export const randomId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 18);

/** The pairing this tab is in; undefined until the page is running, null when there is none. */
export function useSession(): Session | null | undefined {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "\u0000");
  return useMemo(() => (raw === "\u0000" ? undefined : raw ? loadSession() : null), [raw]);
}

export type Outcome = ({ kind: "same"; a: string; b: string } | { kind: "not_confirmed"; why: string }) & {
  /** On the first phone: the two clips it was decided on. A different pair is decided again. */
  on?: string;
};

/** "Record now" stays up this long; then the clips are the next thing. */
const RECORD_NOW_S = 15;

export function usePairing(s: Session) {
  const [status, setStatus] = useState<"connecting" | "open" | "failed">("connecting");
  const [peer, setPeer] = useState<{ id: string; role: Role; lastSeen: number } | null>(null);
  const [candidate, setCandidate] = useState<{ id: string; role: Role } | null>(null);
  const [accepted, setAcceptedNow] = useState<string | null>(s.peer ?? null);
  const setAccepted = useCallback(
    (id: string) => {
      setAcceptedNow(id);
      if (s.peer !== id) saveSession({ ...s, peer: id });
    },
    [s],
  );
  const [samples, setSamples] = useState<ClockSample[]>([]);
  const [startAt, setStartAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [mine, setMine] = useState<StoredAnalysis[]>([]);
  const [chosen, setChosen] = useState<string>("");
  const [incoming, setIncoming] = useState<StoredAnalysis | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [sent, setSent] = useState<"no" | "sending" | "sent" | "failed">("no");
  const [error, setError] = useState<string | null>(null);
  // The second phone's last result, kept to send again until the first phone confirms it (it may
  // have been away checking its own clip when it was sent: a broadcast isn't kept for anyone).
  const lastSent = useRef<{ pieces: PairMessage[]; at: number } | null>(null);
  // The first phone's answer and the clip it is set against, for messages that arrive later.
  const decided = useRef<Outcome | null>(null);
  const chosenRef = useRef("");
  useEffect(() => {
    decided.current = outcome;
    chosenRef.current = chosen;
  }, [outcome, chosen]);
  const transport = useRef<PairTransport | null>(null);
  const pings = useRef(new Map<number, number>());
  const pingId = useRef(0);
  const pieces = useRef(new Reassembler());
  const offset = useMemo(() => clockOffset(samples), [samples]);
  const clockOffsetRef = useRef<ClockOffset | null>(null);
  useEffect(() => {
    clockOffsetRef.current = offset;
  }, [offset]);
  const paired = !!accepted;
  const connected = !!peer && now - peer.lastSeen < 6000;

  /** Another ball: the last one's clip and answer are no longer this one's. */
  const forget = useCallback(() => {
    setChosen("");
    setIncoming(null);
    setOutcome(null);
    setSent("no");
    lastSent.current = null;
  }, []);

  const send = useCallback(async (m: PairMessage) => {
    try {
      await transport.current?.send(m);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The message didn't go through.");
    }
  }, []);

  // Messages from the other phone.
  const onMessage = useCallback(
    async (m: PairMessage) => {
      if (m.from === s.me) return;
      // Once paired, only the paired phone is heard.
      if (accepted && m.from !== accepted) return;
      switch (m.t) {
        case "hello":
          if (m.protocol !== PAIR_PROTOCOL) return;
          // Another second phone with the same code is not the one this phone joins.
          if (!s.host && !m.host) return;
          if (s.host && !accepted) setCandidate({ id: m.from, role: m.role });
          // The paired phone came back (reloaded, or after checking its clip): accept it again.
          if (s.host && accepted === m.from) void send({ t: "accept", from: s.me, peer: m.from });
          // The first phone is there and hasn't confirmed this phone's result: send it again.
          if (!s.host && accepted === m.from && lastSent.current && Date.now() - lastSent.current.at > RESEND_EVERY_MS) {
            lastSent.current.at = Date.now();
            for (const p of lastSent.current.pieces) await send(p);
          }
          setPeer({ id: m.from, role: m.role, lastSeen: Date.now() });
          return;
        case "accept":
          if (!s.host && m.peer === s.me) {
            setAccepted(m.from);
            setPeer((p) => (p ? { ...p, lastSeen: Date.now() } : p));
          }
          return;
        case "ping":
          setPeer((p) => (p && p.id === m.from ? { ...p, lastSeen: Date.now() } : p));
          await send({ t: "pong", from: s.me, id: m.id, sentAt: m.sentAt, receivedAt: Date.now() });
          return;
        case "pong": {
          const sentAt = pings.current.get(m.id);
          if (sentAt === undefined) return;
          pings.current.delete(m.id);
          setSamples((xs) => [...xs.slice(-19), { sentAt, remoteAt: m.receivedAt, backAt: Date.now() }]);
          setPeer((p) => (p ? { ...p, lastSeen: Date.now() } : p));
          return;
        }
        case "countdown":
          // The first phone's moment, on this phone's clock.
          setStartAt(m.startAt - (clockOffsetRef.current?.offsetMs ?? 0));
          if (s.filmed) forget();
          saveSession({ ...s, filmed: true, since: s.filmed ? Date.now() : s.since });
          return;
        case "piece": {
          const text = pieces.current.add(m);
          if (!text || !s.host) return;
          const r = readResult(text);
          if (!r) return setError("A result arrived that Aline couldn't read, so it wasn't saved.");
          const stored: StoredAnalysis = {
            id: r.id,
            createdAt: new Date().toISOString(),
            recordedAt: r.recordedAt,
            payload: r.payload as StoredAnalysis["payload"],
            title: r.title || "Other angle",
            notes: "",
            tags: ["two-phones"],
            representative: false,
            cloud: null,
          };
          // Sent again (the other phone hadn't heard back) and already decided on: answer again.
          const was = decided.current;
          if (was && was.on === `${chosenRef.current}|${r.id}`) return void send({ t: "received", from: s.me, id: r.id, outcome: was.kind });
          await saveAnalysis(stored, fromBase64(r.tracks), {});
          setIncoming(stored);
          return;
        }
        case "received":
          lastSent.current = null;
          setOutcome(m.outcome === "same" ? { kind: "same", a: "", b: "" } : { kind: "not_confirmed", why: "The first phone couldn't confirm the two clips show the same ball." });
          return;
      }
    },
    [accepted, s, send, setAccepted, forget],
  );
  const onMessageRef = useRef(onMessage);
  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  // The channel, for as long as this screen is open.
  useEffect(() => {
    const t = openTransport(s.code, (m) => void onMessageRef.current(m), setStatus);
    transport.current = t;
    return () => {
      t.close();
      transport.current = null;
    };
  }, [s.code]);

  // Saying hello (until paired, and then as a heartbeat), and the clock checks.
  useEffect(() => {
    if (status !== "open") return;
    const hello = () => void send({ t: "hello", from: s.me, role: s.role, protocol: PAIR_PROTOCOL, host: s.host });
    hello();
    const h = setInterval(hello, 2000);
    return () => clearInterval(h);
  }, [status, s, send]);
  useEffect(() => {
    if (!paired) return;
    const ping = () => {
      const id = ++pingId.current;
      pings.current.set(id, Date.now());
      void send({ t: "ping", from: s.me, id, sentAt: Date.now() });
    };
    ping();
    const p = setInterval(ping, samples.length < 10 ? 700 : 5000);
    return () => clearInterval(p);
  }, [paired, s.me, send, samples.length >= 10]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  // This phone's own checked clips (newest first).
  useEffect(() => {
    listAnalyses()
      .then((all) => {
        const own = all.filter((a) => !a.tags.includes("two-phones") && a.payload.mode !== "posture_screen").sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
        setMine(own);
        setChosen((c) => c || clipSincePairing(own, s.since ?? s.startedAt));
      })
      .catch(() => {});
  }, [startAt, now > (startAt ?? Infinity) + 10_000]); // eslint-disable-line react-hooks/exhaustive-deps

  // The first phone checks the same ball once it has both results.
  useEffect(() => {
    const on = `${chosen}|${incoming?.id ?? ""}`;
    if (!s.host || !incoming || !chosen) return;
    if (decided.current?.on === on) return;
    (async () => {
      const own = await getAnalysis(chosen);
      const [ta, tb] = await Promise.all([getTracks(chosen), getTracks(incoming.id)]);
      if (!own || !ta || !tb) return setOutcome({ kind: "not_confirmed", why: "One of the two results couldn't be read on this phone.", on });
      const [oa, ob] = await Promise.all([decodeTracks(ta), decodeTracks(tb)]);
      const r = pairOutcome({ payload: own.payload, obs: oa }, { payload: incoming.payload, obs: ob });
      if (r.together) {
        await updateAnalysis(own.id, { otherAngle: incoming.id });
        await updateAnalysis(incoming.id, { otherAngle: own.id });
        setOutcome({ kind: "same", a: own.id, b: incoming.id, on });
        void send({ t: "received", from: s.me, id: incoming.id, outcome: "same" });
      } else {
        setOutcome({ kind: "not_confirmed", why: r.why, on });
        void send({ t: "received", from: s.me, id: incoming.id, outcome: "not_confirmed" });
      }
    })().catch(() => setOutcome({ kind: "not_confirmed", why: "The two clips couldn't be compared on this phone.", on }));
  }, [s, incoming, chosen, send]);

  const left = startAt === null ? null : Math.ceil((startAt - now) / 1000);
  const chosenClip = mine.find((a) => a.id === chosen) ?? null;

  return {
    status,
    /** Paired, and heard from in the last few seconds. */
    connected,
    paired,
    /** On the first phone: a phone that joined with the code and waits to be let in. */
    candidate: s.host && !accepted ? candidate : null,
    turnAway: () => setCandidate(null),
    accept: () => {
      if (!candidate) return;
      setAccepted(candidate.id);
      void send({ t: "accept", from: s.me, peer: candidate.id });
    },
    /** The number both phones show, so that a stranger who guessed the code is seen. */
    check: accepted ? pairCheck(s.me, accepted) : candidate ? pairCheck(s.me, candidate.id) : peer ? pairCheck(s.me, peer.id) : null,
    offset,
    /** Seconds to "Record now", 0 while it shows; null when no countdown is running. */
    counting: left !== null && left > -RECORD_NOW_S ? Math.max(0, left) : null,
    countDown: () => {
      const at = Date.now() + COUNTDOWN_S * 1000;
      setStartAt(at);
      void send({ t: "countdown", from: s.me, startAt: at });
      saveSession({ ...s, filmed: true });
    },
    alreadyFilmed: () => saveSession({ ...s, filmed: true }),
    filmAgain: () => {
      forget();
      saveSession({ ...s, filmed: false, since: Date.now() });
    },
    clips: mine,
    clip: chosenClip,
    choose: setChosen,
    incoming,
    outcome,
    sent,
    sendResult: async () => {
      setSent("sending");
      setError(null);
      try {
        const a = await getAnalysis(chosen);
        const t = await getTracks(chosen);
        if (!a || !t) throw new Error("This clip's result isn't on this phone.");
        const list = toPieces(s.me, `${a.id}-${Date.now()}`, JSON.stringify(resultMessage(a, t)));
        setOutcome(null);
        for (const p of list) await transport.current?.send(p);
        lastSent.current = { pieces: list, at: Date.now() };
        setSent("sent");
      } catch (e) {
        setSent("failed");
        setError(e instanceof Error ? e.message : "Couldn't send. Try again.");
      }
    },
    error,
  };
}
