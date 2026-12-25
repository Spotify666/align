"use client";
// The report on paper: the answer, three moments of the clip with the line and what to fix drawn
// on them, the drills, every check and what it can't say. "Download PDF" makes a file on the
// device, the same on any phone or computer; "Print" uses the browser's own print screen.

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buildScene, semanticToJoint } from "@/engine/scene";
import { readingLevel, type ReadingLevel } from "@/engine/summary";
import { J, type AnalysisPayload, type CaptureObservation, type ImgPoint, type LinePartId } from "@/engine/types";
import { forDisplay } from "@/lib/display-text";
import { reportPdf, saveFile } from "@/lib/pdf";
import { DRILL_STEP, reportOnPaper } from "@/lib/report-paper";
import { loadProfile } from "@/lib/store";
import { BONES, SEEN_MIN, SURE_MIN } from "@/lib/viz";
import { Chevron, Download } from "../icons";
import { momentsOf } from "./moments";

const noSubscribe = () => () => {};
const PART_NAME: Record<LinePartId, string> = { head: "Head", shoulder: "Front shoulder", knee: "Front knee" };
const PART_JOINT: Record<LinePartId, "head" | "front_shoulder" | "front_knee"> = { head: "head", shoulder: "front_shoulder", knee: "front_knee" };

const PRIORITY_PART: Record<string, LinePartId> = { line_head: "head", line_shoulder: "shoulder", line_knee: "knee" };

/**
 * The part of the line to mark on the contact frame: only the one the plan asks to fix (so the
 * page and the summary say the same thing), and only while it is out of its range there.
 */
function toFix(p: AnalysisPayload): { part: LinePartId; words: string } | null {
  const l = p.line;
  const part = p.plan ? PRIORITY_PART[p.plan.priority.metricId] : undefined;
  if (!l || !part || p.analysis_status !== "valid") return null;
  const v = l.atReference[part];
  const [lo, hi] = l.bands[part];
  if (v === null || (v >= lo && v <= hi)) return null;
  const words = l.axis === "forward" ? (v < lo ? "behind the front foot" : "too far ahead of the front foot") : "out of line";
  return { part, words };
}

/**
 * One frame of the clip, printed: the picture kept from the recording (when there is one), the
 * tracked body in thin ink, the line (front foot, front knee, front shoulder, head) in the
 * accent, and on the contact frame a ring and a label on each part of the line out of its range.
 * Drawn once into a canvas; nothing moves.
 */
function PrintFrame({ obs, frame, image, mark, front, line: withLine, onPicture }: { obs: CaptureObservation; frame: number; image: string | null; mark: { part: LinePartId; words: string } | null; front: "left" | "right"; line: boolean; onPicture: (frame: number, src: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"drawing" | "photo" | "body">("drawing");
  // The drawing, kept as a compressed picture: what the page and the PDF show.
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const fr = obs.body[frame] ?? [];
    const pts = fr.filter((q): q is NonNullable<ImgPoint> => !!q && q[2] >= 0.3);
    if (pts.length < 6) return;
    // The batter, with room around: a 4:5 crop of the picture.
    const aspect = obs.media.width / Math.max(1, obs.media.height);
    const xs = pts.map((q) => q[0]);
    const ys = pts.map((q) => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    let h = (Math.max(...ys) - Math.min(...ys)) * 1.35;
    let w = (h * 0.8) / aspect;
    w = Math.max(w, (Math.max(...xs) - Math.min(...xs)) * 1.3);
    h = Math.max(h, (w * aspect) / 0.8);
    const view = { x: cx - w / 2, y: cy - h / 2, w, h };
    const W = 480;
    const H = 600;
    c.width = Math.round(W * 1.5);
    c.height = Math.round(H * 1.5);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(1.5, 1.5);
    const X = (x: number) => ((x - view.x) / view.w) * W;
    const Y = (y: number) => ((y - view.y) / view.h) * H;
    const css = getComputedStyle(c);
    const ink = css.getPropertyValue("--fg").trim() || "#111";
    const accent = css.getPropertyValue("--brand").trim() || "#B54700";
    const paper = css.getPropertyValue("--paper").trim() || "#fff";

    const finish = (photo: boolean) => {
      // Body: thin ink, dotted where the tracker was unsure.
      ctx.lineCap = "round";
      for (const [a, b] of BONES) {
        const pa = fr[J[a]];
        const pb = fr[J[b]];
        if (!pa || !pb) continue;
        if (Math.min(pa[2], pb[2]) < SEEN_MIN) continue;
        const low = Math.min(pa[2], pb[2]) < SURE_MIN;
        ctx.setLineDash(low ? [2, 4] : []);
        ctx.beginPath();
        ctx.moveTo(X(pa[0]), Y(pa[1]));
        ctx.lineTo(X(pb[0]), Y(pb[1]));
        // Over a picture, white on a thin dark edge: it reads on white pads and on grass.
        if (photo && !low) {
          ctx.strokeStyle = "rgba(5,5,5,0.55)";
          ctx.lineWidth = 4.5;
          ctx.stroke();
        }
        ctx.strokeStyle = photo ? "rgba(255,255,255,0.95)" : ink;
        ctx.lineWidth = low ? 1.2 : 2;
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // Without a picture behind it, the head: a body with no head reads as a drawing gone wrong.
      const head = fr[J.nose];
      if (!photo && head && head[2] >= SEEN_MIN) {
        ctx.strokeStyle = ink;
        ctx.fillStyle = paper;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(X(head[0]), Y(head[1]), 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // The line: front foot, front knee, front shoulder, head.
      const at = (s: "front_ankle" | "front_knee" | "front_shoulder" | "head") => fr[J[semanticToJoint(s, front)]];
      const line = (["front_ankle", "front_knee", "front_shoulder", "head"] as const).map(at);
      if (withLine && line.every(Boolean)) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 3;
        ctx.beginPath();
        line.forEach((q, i) => (i ? ctx.lineTo(X(q![0]), Y(q![1])) : ctx.moveTo(X(q![0]), Y(q![1]))));
        ctx.stroke();
        ctx.fillStyle = accent;
        for (const q of line) {
          ctx.beginPath();
          ctx.arc(X(q![0]), Y(q![1]), 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // What to fix, on the part itself: a ring (the words are under the picture, where they can be read).
      const q = mark ? at(PART_JOINT[mark.part]) : null;
      if (q) {
        ctx.strokeStyle = photo ? "#fff" : paper;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(X(q[0]), Y(q[1]), 32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 4;
        ctx.setLineDash([7, 4]);
        ctx.beginPath();
        ctx.arc(X(q[0]), Y(q[1]), 32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const src = c.toDataURL("image/jpeg", 0.82);
      setPicture(src);
      onPicture(frame, src);
      setState(photo ? "photo" : "body");
    };

    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, W, H);
    if (!image) return finish(false);
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, view.x * img.naturalWidth, view.y * img.naturalHeight, view.w * img.naturalWidth, view.h * img.naturalHeight, 0, 0, W, H);
      finish(true);
    };
    img.onerror = () => finish(false);
    img.src = image;
  }, [obs, frame, image, mark, front, withLine, onPicture]);
  return (
    <>
      <canvas ref={ref} className="hidden" aria-hidden />
      {picture ? (
        // A picture made on this device from the report's own data.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt="" className="block aspect-[4/5] w-full rounded-xl border border-line" />
      ) : (
        <span className="block aspect-[4/5] w-full rounded-xl border border-line" aria-hidden />
      )}
      {state === "drawing" && <span className="sr-only">Drawing…</span>}
    </>
  );
}

/** Made from the same stored result as the screen, in the daylight theme, readable in black and white. */
export function PrintReport({ payload: stored, obs, keyframes, title, backHref, unchosen }: { payload: AnalysisPayload; obs: CaptureObservation; keyframes: Record<number, string>; title?: string; backHref: string; unchosen?: boolean }) {
  const p = useMemo(() => forDisplay(stored), [stored]);
  const level = useSyncExternalStore(noSubscribe, () => readingLevel(loadProfile().ageBand, loadProfile().level), () => "plain" as ReadingLevel);
  const paper = useMemo(() => reportOnPaper(p, { level, mediaKind: obs.media.kind, unchosen }), [p, level, obs.media.kind, unchosen]);
  const moments = useMemo(() => momentsOf(p, obs), [p, obs]);
  const mark = useMemo(() => toFix(p), [p]);
  const front = useMemo(() => buildScene(obs).front, [obs]);
  const photo = p.mode === "posture_screen";
  const pictures = useRef(new Map<number, string>());
  const keep = useCallback((frame: number, src: string) => void pictures.current.set(frame, src), []);
  const [state, setState] = useState<"idle" | "making" | "failed">("idle");
  const ring = mark ? `The ring: ${PART_NAME[mark.part].toLowerCase()} ${mark.words}` : null;

  // Paper is light: the daylight theme while this page is open (set before the frames draw).
  useLayoutEffect(() => {
    const root = document.documentElement;
    const was = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "light");
    return () => {
      if (was) root.setAttribute("data-theme", was);
      else root.removeAttribute("data-theme");
    };
  }, []);

  const download = async () => {
    setState("making");
    try {
      const drawn = moments.flatMap((m) => {
        const src = pictures.current.get(m.frame);
        return src ? [{ src, name: m.name, note: m.contact && ring ? `${ring}.` : undefined }] : [];
      });
      saveFile(await reportPdf(paper, { title, pictures: drawn, sample: p.demo }));
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  return (
    <main id="main" className="print-report mx-auto max-w-3xl bg-bg px-4 py-4 text-fg sm:px-8 sm:py-8">
      <div className="no-print mb-6">
        <Link href={backHref} className="-ml-1 inline-flex min-h-12 items-center gap-1 pr-3 text-fg-muted hover:text-fg">
          <Chevron size={18} className="rotate-180" /> Back to the report
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-primary btn-lg" disabled={state === "making"} onClick={download}>
            <Download size={18} /> {state === "making" ? "Making it…" : "Download PDF"}
          </button>
          <button type="button" className="btn btn-ghost btn-lg" onClick={() => window.print()}>
            Print
          </button>
        </div>
        {state === "failed" && <p role="alert" className="mt-3 text-sm text-bad">The file couldn&apos;t be made on this device. Try Print, and choose “Save as PDF” there.</p>}
      </div>

      <header className="flex items-baseline justify-between gap-4 border-b border-fg pb-3">
        <p className="display text-lg">Aline</p>
        <p className="text-right text-sm text-fg-muted">
          {[paper.shot, paper.day, title].filter(Boolean).join(", ")}
        </p>
      </header>
      {p.demo && <p className="mt-3 text-sm text-fg-muted">A sample made from generated movement, not a real recording.</p>}

      <section aria-labelledby="p-summary" className="print-keep mt-6">
        <h1 id="p-summary" className="display text-3xl">{paper.verdict}</h1>
        <ul className="mt-4 space-y-1.5">
          {paper.lines.map((l) => (
            <li key={l.text} className={l.word ? "grid grid-cols-[6rem_1fr] gap-x-3" : ""}>
              {l.word && <span className={`font-semibold ${l.word === "Fix" ? "text-brand" : l.word === "Good" ? "text-ok" : "text-fg-muted"}`}>{l.word}</span>}
              <span className={l.word === "Fix" ? "font-semibold" : ""}>{l.text}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-fg-muted">{paper.angle}</p>
      </section>

      {moments.length > 0 && (
        <section aria-labelledby="p-moments" className="mt-8">
          <h2 id="p-moments" className="text-lg font-semibold">{photo ? "Your position" : "Three moments of the shot"}</h2>
          <div className={`mt-3 grid gap-3 ${moments.length === 1 ? "max-w-xs" : "grid-cols-3"}`}>
            {moments.map((m) => (
              <figure key={m.frame} className="print-keep">
                <PrintFrame obs={obs} frame={m.frame} image={keyframes[m.frame] ?? null} mark={m.contact ? mark : null} front={front} line={!!p.line} onPicture={keep} />
                <figcaption className="mt-1.5 text-sm">
                  {!photo && <span className="block font-semibold">{m.name}</span>}
                  {m.contact && ring && <span className="block text-fg-muted">{ring}.</span>}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {paper.plan && (
        <section aria-labelledby="p-plan" className="mt-8">
          <h2 id="p-plan" className="text-lg font-semibold">What to work on</h2>
          <p className="mt-2 font-semibold">{paper.plan.fix}</p>
          <p className="text-fg-muted">{paper.plan.why}</p>
          <ol className="mt-4 space-y-4">
            {[paper.plan.first, ...paper.plan.rest].map((d, i) => (
              <li key={d.id} className="print-keep">
                <p className="font-semibold">{i === 0 ? "Start here" : "Then"}: {d.name}</p>
                <p className="text-sm">{DRILL_STEP[d.level ?? 3]}. {d.constraint}</p>
                <p className="text-sm text-fg-muted">
                  {d.dosage}. Done when: {d.passCondition}
                </p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-fg-muted">{paper.plan.retest}</p>
        </section>
      )}

      {paper.checks.length > 0 && (
        <section aria-labelledby="p-measures" className="mt-8">
          <h2 id="p-measures" className="text-lg font-semibold">{paper.graded ? "Every check" : "What was still seen"}</h2>
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-fg-muted">
                <th scope="col" className="py-1.5 pr-3 font-normal">Check</th>
                <th scope="col" className="py-1.5 pr-3 font-normal">You</th>
                {paper.graded && <th scope="col" className="py-1.5 font-normal">Aim for</th>}
              </tr>
            </thead>
            <tbody>
              {paper.checks.map((c) => (
                <tr key={c.id} className="print-keep border-t border-line align-top">
                  <th scope="row" className={`py-2 pr-3 text-left ${c.off ? "font-semibold" : "font-normal"}`}>{c.off && "Fix: "}{c.reading === "Not marked" ? c.name : c.reading}</th>
                  <td className="py-2 pr-3">{c.you}</td>
                  {paper.graded && <td className="py-2 text-fg-muted">{c.aim}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <footer className="mt-8 space-y-1 border-t border-line pt-4 text-sm text-fg-muted">
        {paper.notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
        <p className="pt-2 text-xs">{paper.version}</p>
      </footer>
    </main>
  );
}
