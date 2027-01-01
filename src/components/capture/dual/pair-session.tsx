"use client";
// Two phones, one ball: the screens. One step at a time: join the phones, film together, check this
// phone's own clip, then see both angles. What the phones know of each other is in lib/pair-state.ts,
// what passes between them (and what never does) in lib/pair-live.ts.

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useAwake } from "@/lib/awake";
import { cleanCode, CODE_LENGTH, codeTrouble, COUNTDOWN_S, newCode, ROLE_NAME, SESSION_MINUTES, type Role } from "@/lib/pair";
import { WHY } from "@/lib/pair-decide";
import { keepPairing, useKeptPairing, whyOver } from "@/lib/pair-kept";
import { livePairing, type LivePairing, type PairView } from "@/lib/pair-live";
import { begin, type Pairing } from "@/lib/pair-state";
import { shareOrCopy } from "@/lib/share";
import { shotOf, SHOT_NAME } from "@/lib/shot-words";
import type { StoredAnalysis } from "@/lib/store";
import { Pills } from "../../common/pills";
import { Check, Chevron } from "../../icons";
import { DualPlan } from "../pitch-guide";

const ROLES = (["side", "front"] as const).map((id) => ({ id, label: ROLE_NAME[id] }));
const newId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 18);
/** The second phone takes the place the first one didn't, once it hears which. */
const join = (code: string) => keepPairing(begin(code, false, "front", newId(), Date.now()));

export function PairSession() {
  const kept = useKeptPairing();
  // Opened from the link the first phone sent: it joins by itself, and a reload doesn't join again.
  useEffect(() => {
    const code = cleanCode(new URLSearchParams(window.location.search).get("code") ?? "");
    if (!code) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    join(code);
  }, []);
  return (
    <div className="mx-auto max-w-xl px-4 pb-14 pt-2 sm:px-6 sm:pt-6">
      <Link href="/check" className="-ml-1 inline-flex min-h-12 items-center gap-1 pr-3 text-fg-muted hover:text-fg">
        <Chevron size={18} className="rotate-180" /> Check your shot
      </Link>
      <h1 className="display mt-2 text-title sm:text-5xl">Two phones, one ball</h1>
      {kept === undefined ? null : kept ? <Paired key={kept.code} first={kept} /> : <Choose />}
      {/* Comes with the step above it, so nothing on the page moves when that is read. */}
      <p className={`mt-10 text-sm text-fg-muted ${kept === undefined ? "invisible" : ""}`}>The phones only send each other numbers. Your video and its sound stay where they are, and we don&apos;t keep any of it.</p>
    </div>
  );
}

function Choose() {
  const [role, setRole] = useState<Role>("side");
  const [typed, setTyped] = useState("");
  const [tried, setTried] = useState(false);
  const wrong = tried && typed && !cleanCode(typed) ? (codeTrouble(typed) ?? `A code is ${CODE_LENGTH} letters and numbers.`) : null;
  const over = whyOver();
  return (
    <>
      <p className="mt-2 text-lg leading-snug text-fg-muted">One at the side, one at the bowler&apos;s end.</p>
      {over && (
        <p role="status" className="mt-4 font-medium">
          {over === "ended" ? "The other phone ended the pairing." : `The pairing ended: nobody used it for ${SESSION_MINUTES} minutes.`} Start another when you are ready.
        </p>
      )}
      <div className="mt-5 space-y-6">
        <DualPlan />
        <Pills label="Where is this phone?" options={ROLES} value={role} onChange={setRole} />
        <button type="button" className={`btn btn-lg w-full ${typed ? "btn-ghost" : "btn-primary"}`} onClick={() => keepPairing(begin(newCode(), true, role, newId(), Date.now()))}>
          Get a code
        </button>
        <form
          className="border-t border-line pt-5"
          onSubmit={(e) => {
            e.preventDefault();
            const code = cleanCode(typed);
            if (code) join(code);
            else setTried(true);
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
              aria-invalid={!!wrong}
              aria-describedby={wrong ? "pair-code-wrong" : undefined}
              onChange={(e) => setTyped(e.target.value)}
            />
            <button type="submit" className={`btn ${typed ? "btn-primary" : "btn-ghost"}`} disabled={!typed}>Join</button>
          </div>
          {wrong && <p id="pair-code-wrong" role="alert" className="mt-2 font-medium text-bad">{wrong}</p>}
        </form>
      </div>
    </>
  );
}

const nameOf = (a: StoredAnalysis) => `${a.title || SHOT_NAME[shotOf(a)]}, ${new Date(a.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
type Both = { v: PairView; live: LivePairing };

function Paired({ first }: { first: Pairing }) {
  const [live] = useState(() => livePairing(first));
  useEffect(() => live.open(), [live]);
  const v = useSyncExternalStore(live.subscribe, live.view, live.view);
  useAwake(v.stage !== "done");
  const at = { join: 1, film: 2, count: 2, record: 2, clip: 3, done: 4 }[v.stage];
  const step = (n: number) => ({ n, at });
  const both = { v, live };
  return (
    <>
      <p className="mt-2 text-lg leading-snug text-fg-muted">{v.kept.host || v.kept.peer || v.check ? `This phone films ${ROLE_NAME[v.kept.role].toLowerCase()}.` : `Joining ${v.kept.code}.`}</p>
      {v.trouble && <p role="alert" className="mt-4 font-medium text-bad">{v.trouble}</p>}
      <ol className="mt-6 border-t border-line">
        <Step {...step(1)} title="Join the phones" done={<Other v={v} />}>
          {v.kept.host ? <LetIn {...both} /> : <AskIn {...both} />}
        </Step>
        <Step {...step(2)} title="Film the ball together" done="Filmed">
          <Film {...both} />
        </Step>
        <Step {...step(3)} title="Check this phone's clip" done="Checked">
          <Clip {...both} />
        </Step>
        <Step {...step(4)} title="See both angles">
          <p role="status">{v.kept.host ? "It is the same ball, so both angles are one result." : "It is the same ball. Both angles are one result, on the first phone."}</p>
          {v.kept.host && <Link href={`/angles?a=${v.kept.clip}&b=${v.kept.incoming}`} className="btn btn-primary btn-lg mt-4">See both angles</Link>}
          <Another live={live} label="Film another ball" />
        </Step>
      </ol>
      <button type="button" className="btn btn-quiet mt-4 -ml-4" onClick={live.end}>End this pairing</button>
    </>
  );
}

/** One step: what it is, open while it is the one to do, a tick and a word once it is done. */
function Step({ n, at, title, done, children }: { n: number; at: number; title: string; done?: ReactNode; children: ReactNode }) {
  const now = n === at;
  return (
    <li className="flex gap-3.5 border-b border-line py-4 big:flex-col big:gap-2" aria-current={now ? "step" : undefined}>
      <span aria-hidden className={`num grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-semibold ${n < at ? "bg-ok/15 text-ok" : now ? "bg-fg text-bg" : "border border-line-strong text-fg-subtle"}`}>
        {n < at ? <Check size={16} /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className={n > at ? "text-lg text-fg-subtle" : "text-lg font-semibold"}>{title}</h2>
        {n < at && done && <div className="text-sm text-fg-muted">{done}</div>}
        {now && <div className="mt-2">{children}</div>}
      </div>
    </li>
  );
}

/** How the other phone is, once the two are joined. */
function Other({ v }: { v: PairView }) {
  return (
    <span role="status">
      {v.line !== "open" ? "This phone has no connection. Trying again…" : v.there ? "Joined" : v.away ? "The other phone is away from this page. It comes back by itself." : "The other phone isn't answering. It comes back by itself when its page is open."}
    </span>
  );
}

const Number = ({ v }: { v: PairView }) => <strong className="num display block py-1 text-5xl">{v.check}</strong>;
const Waiting = ({ v, children }: { v: PairView; children: ReactNode }) => (
  <p role="status" className="mt-3 text-fg-muted">{v.line === "open" ? children : v.line === "lost" ? "No connection. Trying again…" : "Connecting…"}</p>
);

/** The first phone: its code, then whether to let the phone that used it in. */
function LetIn({ v, live }: Both) {
  const [said, setSaid] = useState<string | null>(null);
  if (v.check)
    return (
      <>
        <p>Does the other phone show this number?</p>
        <Number v={v} />
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary btn-lg" onClick={live.letIn}>Yes, join them</button>
          <button type="button" className="btn btn-ghost btn-lg" onClick={live.turnAway}>No</button>
        </div>
      </>
    );
  const link = `${location.origin}/check/pair?code=${v.kept.code}`;
  const send = async () => {
    const did = await shareOrCopy({ title: "Two phones, one ball", text: "Open this on the other phone:", url: link });
    setSaid(did === "copied" ? "Link copied." : did === "failed" ? "Couldn't send it. Type the code instead." : null);
  };
  return (
    <>
      <p>On the other phone, open {location.host}/check/pair and type:</p>
      {/* Read out loud to the other phone, so it stays one line: six Ws fit across the smallest phone. */}
      <p className="num display mt-2 whitespace-nowrap text-[min(3rem,13.4vw)] tracking-[0.15em]" aria-label={`Code ${v.kept.code.split("").join(" ")}`}>{v.kept.code}</p>
      <button type="button" className="btn btn-ghost mt-3" onClick={() => void send()}>Send a link instead</button>
      {said && <p role="status" className="mt-2 text-sm text-fg-muted">{said}</p>}
      {v.version ? <OldVersion /> : <Waiting v={v}>Waiting for the other phone…</Waiting>}
    </>
  );
}

const OldVersion = () => (
  <div className="mt-3">
    <p role="alert" className="font-medium">The two phones have different versions of Aline. Reload this page on both.</p>
    <button type="button" className="btn btn-ghost mt-3" onClick={() => location.reload()}>Reload</button>
  </div>
);

/** The second phone: finding the first one, and being let in. */
function AskIn({ v, live }: Both) {
  const other = (
    <button type="button" className="btn btn-ghost btn-lg" onClick={() => keepPairing(null)}>Type another code</button>
  );
  if (v.version) return <OldVersion />;
  if (v.refused)
    return (
      <>
        <p role="alert" className="font-medium">{v.refused === "no" ? "The first phone said no." : "Two phones are already joined with this code."}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          {v.refused === "no" && <button type="button" className="btn btn-primary btn-lg" onClick={() => live.askAgain(newId())}>Ask again</button>}
          {other}
        </div>
      </>
    );
  if (v.check)
    return (
      <>
        <p>If the first phone shows this number, say yes there.</p>
        <Number v={v} />
        <Waiting v={v}>Waiting for the first phone…</Waiting>
      </>
    );
  if (v.nobody && v.line === "open")
    return (
      <>
        <p role="alert" className="font-medium">No phone answers to {v.kept.code}.</p>
        <p className="mt-1 text-fg-muted">Check the code, and keep the page open on the first phone. Still looking.</p>
        <div className="mt-4">{other}</div>
      </>
    );
  return <Waiting v={v}>Looking for the phone with this code…</Waiting>;
}

function Film({ v, live }: Both) {
  if (v.stage === "count")
    return (
      <>
        <p className="display num py-2 text-center text-7xl" aria-live="assertive">{v.left}</p>
        <p className="text-center text-fg-muted">{!v.told ? "The other phone hasn't answered yet." : v.slow ? "The connection is slow: the phones may be a moment apart." : "Press record when it says so."}</p>
      </>
    );
  if (v.stage === "record")
    return (
      <>
        <p className="display py-2 text-center text-6xl" aria-live="assertive">Record now</p>
        <button type="button" className="btn btn-ghost btn-lg mt-2 w-full" onClick={live.alreadyFilmed}>Filmed it</button>
      </>
    );
  return (
    <>
      <p>
        {v.kept.host ? `Open the camera on both phones, then tap Start. Both count down from ${COUNTDOWN_S}.` : "Get your camera ready. The first phone starts the countdown."}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {v.kept.host && <button type="button" className="btn btn-primary btn-lg" disabled={!v.there} onClick={live.start}>Start</button>}
        <button type="button" className="btn btn-ghost btn-lg" onClick={live.alreadyFilmed}>Already filmed</button>
      </div>
    </>
  );
}

function Clip({ v, live }: Both) {
  const { host, clip, incoming, sent, outcome } = v.kept;
  if (!clip)
    return (
      <>
        <p>Check the clip you just filmed. You come back here after.{incoming ? " The other phone's result has arrived." : ""}</p>
        <Link href="/check?for=pair" className="btn btn-primary btn-lg mt-4">Check my clip</Link>
        {v.clips.length > 0 && <Pick v={v} live={live} label="Or choose one you have checked" />}
        <Another live={live} label="Film it again" />
      </>
    );
  const apart = outcome?.is === "apart";
  const news = apart
    ? null
    : host
      ? incoming ? "Setting the two side by side…" : "Waiting for the other phone's result…"
      : sent !== clip ? null : outcome?.is === "kept" ? "The first phone has it. Its own clip is next." : v.there ? "Sending…" : "It goes as soon as the first phone is back. Keep this page open.";
  return (
    <>
      <Pick v={v} live={live} label="This phone's clip" />
      <Link href={`/report/${clip}`} className="mt-1 inline-flex min-h-12 items-center underline underline-offset-4">See its report</Link>
      {!host && sent !== clip && <button type="button" className="btn btn-primary btn-lg mt-3 flex" onClick={live.send}>Send the result</button>}
      {news && <p role="status" className="mt-3 text-fg-muted">{news}</p>}
      {apart && (
        <p role="status" className="mt-3">
          <strong>They stay two reports.</strong> {WHY[outcome.why ?? "unreadable"]}
        </p>
      )}
      <Another live={live} label={apart ? "Film another ball" : "Film it again"} strong={apart} />
    </>
  );
}

/** The other phone goes along: both are back at filming. */
const Another = ({ live, label, strong }: { live: LivePairing; label: string; strong?: boolean }) => (
  <button type="button" className={`mt-3 flex ${strong ? "btn btn-primary btn-lg" : "btn btn-quiet -ml-4"}`} onClick={live.another}>{label}</button>
);

function Pick({ v, live, label }: Both & { label: string }) {
  return (
    <label className="mt-4 block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      <select className="field w-full" value={v.kept.clip ?? ""} onChange={(e) => live.choose(e.target.value)}>
        {!v.kept.clip && <option value="">Choose the clip of this ball</option>}
        {v.clips.map((a) => (
          <option key={a.id} value={a.id}>{nameOf(a)}</option>
        ))}
      </select>
    </label>
  );
}
