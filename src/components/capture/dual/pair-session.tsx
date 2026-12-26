"use client";
// Two phones, one ball: the screens. One step at a time: join the phones, film together, check
// this phone's own clip, then see both angles. What passes between the phones, and what never
// does, is in use-pairing.ts.

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { cleanCode, COUNTDOWN_S, newCode, ROLE_NAME, syncWords, type Role } from "@/lib/pair";
import { shotOf, SHOT_NAME } from "@/lib/shot-words";
import type { StoredAnalysis } from "@/lib/store";
import { Pills } from "../../common/pills";
import { Check, Chevron } from "../../icons";
import { DualPlan } from "../pitch-guide";
import { randomId, saveSession, usePairing, useSession, type Session } from "./use-pairing";

const ROLES = (["side", "front"] as const).map((id) => ({ id, label: ROLE_NAME[id] }));

export function PairSession() {
  const session = useSession();
  return (
    <div className="mx-auto max-w-xl px-4 pb-14 pt-2 sm:px-6 sm:pt-6">
      <Link href="/check" className="-ml-1 inline-flex min-h-12 items-center gap-1 pr-3 text-fg-muted hover:text-fg">
        <Chevron size={18} className="rotate-180" /> Check your shot
      </Link>
      <h1 className="display mt-2 text-title sm:text-5xl">Two phones, one ball</h1>
      {session === undefined ? null : session ? <Paired s={session} /> : <Choose />}
      {/* Comes with the step above it, so nothing on the page moves when that is read. */}
      <p className={`mt-10 text-sm text-fg-muted ${session === undefined ? "invisible" : ""}`}>Only the result passes between the phones. Never video, and nothing is stored on the way.</p>
    </div>
  );
}

function Choose() {
  const [role, setRole] = useState<Role>("side");
  const [typed, setTyped] = useState("");
  const code = cleanCode(typed);
  const begin = (c: string, host: boolean) => saveSession({ code: c, me: randomId(), host, role, startedAt: Date.now() });
  return (
    <>
      <p className="mt-2 text-lg leading-snug text-fg-muted">One at the side, one at the bowler&apos;s end.</p>
      <div className="mt-5 space-y-6">
        <DualPlan />
        <Pills label="Where is this phone?" options={ROLES} value={role} onChange={setRole} />
        <button type="button" className={`btn btn-lg w-full ${typed ? "btn-ghost" : "btn-primary"}`} onClick={() => begin(newCode(), true)}>
          Get a code
        </button>
        <form
          className="border-t border-line pt-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (code) begin(code, false);
          }}
        >
          <label htmlFor="pair-code" className="mb-2 block text-sm font-semibold">Or type the other phone&apos;s code</label>
          <div className="flex gap-2">
            <input
              id="pair-code"
              className="field num min-w-0 flex-1 text-lg uppercase tracking-widest"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={8}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
            <button type="submit" className={`btn ${typed ? "btn-primary" : "btn-ghost"}`} disabled={!code}>Join</button>
          </div>
        </form>
      </div>
    </>
  );
}

const nameOf = (a: StoredAnalysis) => `${a.title || SHOT_NAME[shotOf(a)]}, ${new Date(a.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;

function Paired({ s }: { s: Session }) {
  const p = usePairing(s);
  const together = p.outcome?.kind === "same" ? p.outcome : null;
  const at = !p.paired ? 1 : p.counting !== null ? 2 : together ? 4 : s.filmed ?? (p.clip || p.incoming) ? 3 : 2;
  const step = (n: number) => ({ n, at });
  return (
    <>
      <p className="mt-2 text-lg leading-snug text-fg-muted">This phone films {ROLE_NAME[s.role].toLowerCase()}.</p>
      {p.error && <p role="alert" className="mt-4 font-medium text-bad">{p.error}</p>}
      <ol className="mt-6 border-t border-line">
        <Step {...step(1)} title="Join the phones" done={p.connected ? "Joined" : "The other phone has dropped out. It can come back with the same code."}>
          <Join s={s} p={p} />
        </Step>
        <Step {...step(2)} title="Film the ball together" done="Filmed">
          {p.counting !== null ? (
            <p className="display num py-2 text-center text-7xl" aria-live="assertive">{p.counting || "Record now"}</p>
          ) : (
            <>
              <p>
                {s.host
                  ? `Open the camera on both phones, then tap Start. Both count down from ${COUNTDOWN_S}: press record when they say so.`
                  : "Get your camera ready. The first phone starts the countdown: press record when this one says so."}
              </p>
              <p className="mt-1 text-sm text-fg-muted">{syncWords(p.offset)}</p>
              <div className="mt-4 flex flex-wrap gap-3">
                {s.host && <button type="button" className="btn btn-primary btn-lg" onClick={p.countDown}>Start</button>}
                <button type="button" className="btn btn-ghost btn-lg" onClick={p.alreadyFilmed}>Already filmed</button>
              </div>
            </>
          )}
        </Step>
        <Step {...step(3)} title="Check this phone's clip" done="Checked">
          <Clip s={s} p={p} />
        </Step>
        <Step {...step(4)} title="See both angles">
          {together && (
            <div role="status">
              <p>It is the same ball, so both angles are one result.</p>
              {s.host ? <Link href={`/angles?a=${together.a}&b=${together.b}`} className="btn btn-primary btn-lg mt-4">See both angles</Link> : <p className="mt-1 text-fg-muted">It is on the first phone.</p>}
            </div>
          )}
        </Step>
      </ol>
      <button type="button" className="btn btn-quiet mt-4 -ml-4" onClick={() => saveSession(null)}>End this pairing</button>
    </>
  );
}

/** One step: what it is, open while it is the one to do, a tick and a word once it is done. */
function Step({ n, at, title, done, children }: { n: number; at: number; title: string; done?: string; children: ReactNode }) {
  const now = n === at;
  return (
    <li className="flex gap-3.5 border-b border-line py-4 big:flex-col big:gap-2" aria-current={now ? "step" : undefined}>
      <span aria-hidden className={`num grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-semibold ${n < at ? "bg-ok/15 text-ok" : now ? "bg-fg text-bg" : "border border-line-strong text-fg-subtle"}`}>
        {n < at ? <Check size={16} /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className={n > at ? "text-lg text-fg-subtle" : "text-lg font-semibold"}>{title}</h2>
        {n < at && done && <p className="text-sm text-fg-muted">{done}</p>}
        {now && <div className="mt-2">{children}</div>}
      </div>
    </li>
  );
}

type Pairing = ReturnType<typeof usePairing>;

function Join({ s, p }: { s: Session; p: Pairing }) {
  const number = <strong className="num text-2xl text-fg">{p.check}</strong>;
  return (
    <>
      {s.host && !p.candidate && (
        <>
          <p>On the other phone, open this page and type:</p>
          {/* Read out loud to the other phone, so it stays one line: six Ws fit across the smallest phone. */}
          <p className="num display mt-2 whitespace-nowrap text-[min(3rem,13.4vw)] tracking-[0.15em]" aria-label={`Code ${s.code.split("").join(" ")}`}>{s.code}</p>
        </>
      )}
      {p.candidate && (
        <div>
          <p>A phone wants to join, filming {ROLE_NAME[p.candidate.role].toLowerCase()}. Does it show {number} too?</p>
          {p.candidate.role === s.role && <p className="mt-2 font-medium text-bad">Both phones are in the same place. End this pairing on one of them, and choose the other place.</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary btn-lg" disabled={p.candidate.role === s.role} onClick={p.accept}>Yes, join them</button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={p.turnAway}>No</button>
          </div>
        </div>
      )}
      {!s.host && p.check && <p>This phone shows {number}. Say yes on the first phone if it shows the same.</p>}
      <p role="status" className="mt-3 text-fg-muted">
        {p.status === "failed" ? "Couldn't reach the server. Check the connection." : p.status === "connecting" ? "Connecting…" : s.host ? (p.candidate ? "" : "Waiting for the other phone…") : p.check ? "Waiting for the first phone…" : `Looking for the phone with the code ${s.code}…`}
      </p>
      {p.status === "failed" && <button type="button" className="btn btn-ghost mt-3" onClick={() => location.reload()}>Try again</button>}
    </>
  );
}

function Clip({ s, p }: { s: Session; p: Pairing }) {
  const again = (
    <button type="button" className="btn btn-quiet -ml-4 mt-2" onClick={p.filmAgain}>Film it again</button>
  );
  if (!p.clip)
    return (
      <>
        <p>Check it here in Aline, then come back to this page.{s.host && p.incoming ? " The other phone's result has arrived." : ""}</p>
        <Link href="/check" className="btn btn-primary btn-lg mt-4">Check my clip</Link>
        {p.clips.length > 0 && <Pick p={p} label="Or choose one you have checked" />}
        {again}
      </>
    );
  const waiting = s.host ? !p.incoming && "Waiting for the other phone's result…" : p.sent === "sent" && !p.outcome && "Sent. Keep this page open until the first phone has it.";
  return (
    <>
      <Pick p={p} label="This phone's clip" />
      {!s.host && (
        <button type="button" className={`btn btn-lg mt-4 ${p.sent === "sent" ? "btn-ghost" : "btn-primary"}`} disabled={!p.connected || p.sent === "sending"} onClick={() => void p.sendResult()}>
          {p.sent === "sending" ? "Sending…" : p.sent === "sent" ? "Send it again" : "Send the result"}
        </button>
      )}
      {waiting && <p role="status" className="mt-4 text-fg-muted">{waiting}</p>}
      {p.outcome?.kind === "not_confirmed" && (
        <p role="status" className="mt-4">
          <strong>They stay two reports.</strong> {p.outcome.why}
        </p>
      )}
      {again}
    </>
  );
}

function Pick({ p, label }: { p: Pairing; label: string }) {
  return (
    <label className="mt-4 block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      <select className="field w-full" value={p.clip?.id ?? ""} onChange={(e) => p.choose(e.target.value)}>
        {!p.clip && <option value="">Choose the clip of this ball</option>}
        {p.clips.map((a) => (
          <option key={a.id} value={a.id}>{nameOf(a)}</option>
        ))}
      </select>
    </label>
  );
}
