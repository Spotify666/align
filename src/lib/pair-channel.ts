"use client";
// How the two phones' messages travel: a Supabase Realtime broadcast channel named after the code. It
// passes messages between the phones and stores none (the owner's "pass-through only").
//
// Phones at the edge of a field lose their connection, sleep and wake up. The library comes back by
// itself after some of that, not all: it stays away when the server closes the channel, and a phone
// that slept holds a connection that looks open and is dead, for most of a minute. So the connection
// is dropped and made again from the start at the first sign of trouble: a message the server doesn't
// answer, a closed channel, a phone waking up, its network coming back. Tried against all of these by
// tests/e2e/pair.mjs.

import { RealtimeClient, type RealtimeChannel } from "@supabase/supabase-js";
import { readMessage, type PairMessage } from "./pair";
import { SUPABASE_KEY, SUPABASE_URL } from "./supabase/config";

export interface PairTransport {
  /** Says it, and waits for the server to have it. False: it didn't get there. */
  send(m: PairMessage, patienceMs?: number): Promise<boolean>;
  /** The phone woke up, or its network is back: try now, not in its own time. */
  wake(): void;
  /** The phone says it has no network. */
  lost(): void;
  /** With a last word, if there is one. */
  close(last?: PairMessage): void;
}

const ENDPOINT = `${SUPABASE_URL.replace(/^http/, "ws")}/realtime/v1`;
/** Between one try and the next. */
const AGAIN_MS = [300, 1000, 2000, 4000, 8000];
/** How long the server may take to answer: a message, and a phone joining the channel. */
const ANSWER_MS = 6000;
const JOIN_MS = 8000;
const EVENT = "m";

type Line = { client: RealtimeClient; channel: RealtimeChannel };

export function openTransport(code: string, onMessage: (m: PairMessage) => void, onStatus: (s: "open" | "lost") => void): PairTransport {
  /** The connection being used or made; null between two tries. */
  let line: Line | null = null;
  let open = false;
  let closed = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const drop = () => {
    const old = line;
    line = null;
    open = false;
    clearTimeout(timer);
    void old?.client.disconnect();
  };
  const again = (ms = AGAIN_MS[Math.min(tries++, AGAIN_MS.length - 1)]) => {
    drop();
    if (closed) return;
    onStatus("lost");
    timer = setTimeout(dial, ms);
  };
  function dial() {
    drop();
    const client = new RealtimeClient(ENDPOINT, { params: { apikey: SUPABASE_KEY }, timeout: JOIN_MS });
    const channel = client.channel(`aline-pair-${code}`, { config: { broadcast: { self: false, ack: true } } });
    const mine = (line = { client, channel });
    channel
      .on("broadcast", { event: EVENT }, ({ payload }) => {
        const m = line === mine ? readMessage(payload) : null;
        if (m) onMessage(m);
      })
      .subscribe((status) => {
        if (line !== mine) return;
        if (status !== "SUBSCRIBED") return again();
        tries = 0;
        open = true;
        onStatus("open");
      });
  }
  dial();

  const say = ({ channel }: Line, m: PairMessage, patience: number) => channel.send({ type: "broadcast", event: EVENT, payload: m }, { timeout: patience });
  return {
    async send(m, patience = ANSWER_MS) {
      const at = line;
      if (!at || !open) return false;
      const answer = await say(at, m, patience);
      if (answer === "timed out" && line === at) again(0);
      return answer === "ok";
    },
    wake() {
      if (closed || line) return; // open, or being made already
      tries = 0;
      dial();
    },
    lost: () => again(),
    close(last) {
      closed = true;
      const at = line;
      if (!at || !open || !last) return drop();
      line = null;
      void say(at, last, 1500).finally(() => at.client.disconnect());
    },
  };
}
