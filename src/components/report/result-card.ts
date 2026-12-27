// A result as one picture to send: what was played, what was good, the one thing to fix, and the
// batter drawn from the tracked points at the moment the report shows. Made on the device. It never
// holds the photo, the video, a name or a place: what a person shares of a child's shot is a drawing.
// Always on the dark field, the app's own look, whichever theme it is made in. The layout is worked
// out by `layCard`, which draws nothing and is tested.

import type { AnalysisPayload, CaptureObservation } from "@/engine/types";
import { SHOWN, type AgeView } from "@/lib/age-view";
import { named, type AnswerLine, type NamedLine } from "@/lib/answer-words";
import { batterTrack, framedAlike } from "@/lib/batter-track";
import { fixMark } from "@/lib/shot-mark";
import { shotDay } from "@/lib/shot-words";
import { MARK, VIEW } from "../brand/logo-geometry";
import { batterPainter, type Paint } from "./batter-painter";
import { drawShot } from "./shot-stage";

/** Four by five: the tallest picture messaging apps show whole. */
export const CARD = { w: 1080, h: 1350, edge: 64 } as const;
const INK = { field: "#050505", rule: "#2a2a28", chalk: "#f4f1e8", dust: "#a9a59d", Good: "#7fb89a", Fix: "#ff6a00", Remember: "#a9a59d", Next: "#a9a59d" } as const;
const TYPE = {
  verdict: { size: 84, line: 88, weight: 650, face: "display" },
  said: { size: 40, line: 52, weight: 450, face: "text" },
  fix: { size: 40, line: 52, weight: 600, face: "text" },
  word: { size: 34, line: 52, weight: 600, face: "text" },
  small: { size: 30, line: 40, weight: 450, face: "text" },
} as const;
export type TypeRole = keyof typeof TYPE;
/** The words' column starts here, past the word in front of them. */
const TAB = 206;
const GAP = 16;
const TOP = 152;
const FOOT = 104;
/** Less room than this and the batter can't be read: the last line gives way first. */
const FIGURE_MIN = 420;

/** Broken between words so that no line is wider than `width`. */
export function wrapped(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = out[out.length - 1];
    if (last !== undefined && measure(`${last} ${word}`) <= width) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

export interface CardLayout {
  figure: { x: number; y: number; w: number; h: number };
  /** Each line of writing: where its first letter stands, on its baseline. */
  writing: Array<{ text: string; x: number; y: number; as: TypeRole; ink: string }>;
}

/** Where everything goes. The writing stands at the bottom and the batter gets the room above it. */
export function layCard(verdict: string, lines: AnswerLine[], measure: (text: string, as: TypeRole) => number): CardLayout {
  const wide = CARD.w - 2 * CARD.edge;
  const title = wrapped(verdict, wide, (s) => measure(s, "verdict"));
  const rows = lines.map(named).map((l: NamedLine) => ({ ...l, as: l.word === "Fix" ? ("fix" as const) : ("said" as const), broken: wrapped(l.text, wide - (l.word ? TAB : 0), (s) => measure(s, l.word === "Fix" ? "fix" : "said")) }));
  const height = (rs: typeof rows) => title.length * TYPE.verdict.line + 28 + rs.reduce((h, r) => h + r.broken.length * TYPE.said.line + GAP, 0);
  const room = CARD.h - TOP - FOOT - 44;
  while (rows.length > 1 && room - height(rows) < FIGURE_MIN) rows.splice(rows.findLastIndex((r) => r.word !== "Fix"), 1);
  const figure = { x: CARD.edge, y: TOP, w: wide, h: Math.round(room - height(rows)) };
  const writing: CardLayout["writing"] = [];
  let y = figure.y + figure.h + 44;
  for (const t of title) {
    writing.push({ text: t, x: CARD.edge, y: y + TYPE.verdict.size * 0.8, as: "verdict", ink: INK.chalk });
    y += TYPE.verdict.line;
  }
  y += 28;
  rows.forEach((r, i) => {
    const base = y + TYPE.said.size * 0.86;
    // Said once when two lines share it, as on the screen.
    if (r.word && rows[i - 1]?.word !== r.word) writing.push({ text: r.word, x: CARD.edge, y: base, as: "word", ink: INK[r.word] });
    r.broken.forEach((text, k) => writing.push({ text, x: CARD.edge + (r.word ? TAB : 0), y: base + k * TYPE.said.line, as: r.as, ink: INK.chalk }));
    y += r.broken.length * TYPE.said.line + GAP;
  });
  return { figure, writing };
}

export interface CardOf {
  p: AnalysisPayload;
  /** When it was filmed, where that is known. */
  filmed?: string;
  obs: CaptureObservation;
  age: AgeView;
  /** Whose body the batter is drawn with. */
  who: AgeView;
  verdict: string;
  lines: AnswerLine[];
}

/** The finished picture, as a PNG. Throws when this device can't make one. */
export async function resultCard({ p, filmed, obs, age, who, verdict, lines }: CardOf): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CARD.w;
  canvas.height = CARD.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  const style = getComputedStyle(document.documentElement);
  const face = { display: `${style.getPropertyValue("--font-archivo") || "Archivo"}, sans-serif`, text: `${style.getPropertyValue("--font-geist") || "Geist"}, sans-serif` };
  const font = (as: TypeRole) => `${TYPE[as].weight} ${TYPE[as].size}px ${face[TYPE[as].face]}`;
  // A font the page hasn't used at this weight yet must be there before anything is measured.
  const [paint] = await Promise.all([batterPainter(who), ...(Object.keys(TYPE) as TypeRole[]).map((as) => document.fonts.load(font(as)).catch(() => []))]);

  const set = (as: TypeRole) => {
    ctx.font = font(as);
    if ("letterSpacing" in ctx) ctx.letterSpacing = as === "verdict" ? "-2.5px" : "0px";
  };
  const layout = layCard(verdict, lines, (text, as) => (set(as), ctx.measureText(text).width));

  ctx.fillStyle = INK.field;
  ctx.fillRect(0, 0, CARD.w, CARD.h);
  drawFigure(ctx, layout.figure, { p, obs, age, paint });
  drawMark(ctx, CARD.edge, 58, 62);
  const write = (text: string, x: number, y: number, as: TypeRole, ink: string, align: CanvasTextAlign = "left") => {
    set(as);
    ctx.fillStyle = ink;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };
  ctx.save();
  ctx.font = `650 46px ${face.display}`;
  ctx.fillStyle = INK.chalk;
  ctx.fillText("Aline", CARD.edge + (62 * VIEW.w) / VIEW.h + 20, 106);
  ctx.restore();
  const foot = CARD.h - 60;
  write(shotDay(p.created_at, filmed), CARD.w - CARD.edge, 104, "small", INK.dust, "right");
  write(location.host, CARD.edge, foot, "small", INK.dust);
  write("Drawn from the batter's own shot", CARD.w - CARD.edge, foot, "small", INK.dust, "right");
  for (const w of layout.writing) write(w.text, w.x, w.y, w.as, w.ink);

  return new Promise((done, failed) => canvas.toBlob((b) => (b ? done(b) : failed(new Error("no picture"))), "image/png"));
}

/** The batter at the moment of the one fix (contact when there is nothing to fix), with what this age's report draws. */
function drawFigure(ctx: CanvasRenderingContext2D, box: CardLayout["figure"], { p, obs, age, paint }: Pick<CardOf, "p" | "obs" | "age"> & { paint: Paint | null }) {
  const track = batterTrack(obs);
  const mark = fixMark(p, obs);
  const frame = mark?.frame ?? p.events.find((e) => e.type === "contact")?.frame ?? p.line?.referenceFrame ?? 0;
  // The stage draws its lines for a phone's width: the same picture, larger.
  const k = box.w / 380;
  const size = { w: box.w / k, h: box.h / k };
  const from = framedAlike({ track, frame }, null, size);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 44);
  ctx.clip();
  ctx.translate(box.x, box.y);
  ctx.scale(k, k);
  // The figure itself is made at the card's own size, not a phone's, so its edges are sharp.
  const finer = k / Math.min(window.devicePixelRatio || 1, 2);
  const sharp: Paint | null = paint && ((c, pose, cam, outline) => {
    c.save();
    c.scale(1 / finer, 1 / finer);
    paint(c, pose, { ...cam, W: cam.W * finer, H: cam.H * finer, scale: cam.scale * finer, groundY: cam.groundY * finer }, outline);
    c.restore();
  });
  if (from) drawShot(ctx, { size, obs, track, frame, picture: null, view: from.view, camera: from.you, ground: "line", paint: sharp, shown: SHOWN[age], mark });
  ctx.restore();
  ctx.strokeStyle = INK.rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 44);
  ctx.stroke();
}

function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, height: number) {
  const k = height / VIEW.h;
  ctx.fillStyle = INK.chalk;
  for (const shape of MARK) {
    ctx.beginPath();
    shape.forEach(([a, b], i) => (i ? ctx.lineTo(x + (a - VIEW.x) * k, y + (b - VIEW.y) * k) : ctx.moveTo(x + (a - VIEW.x) * k, y + (b - VIEW.y) * k)));
    ctx.fill();
  }
}
