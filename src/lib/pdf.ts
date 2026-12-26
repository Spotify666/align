"use client";
// The report as a PDF file, made on the device: one tap on any phone or computer, no print screen.
// The same words as the print page (report-paper.ts) and its pictures, on A4, readable in black
// and white.

import type { Paper } from "./report-paper";
import { DRILL_STEP } from "./report-paper";

export interface PaperPicture {
  /** A JPEG data URL, 4 wide by 5 tall. */
  src: string;
  name: string;
  note?: string;
}

type RGB = [number, number, number];
const INK: RGB = [5, 5, 5];
const DUST: RGB = [85, 83, 78];
const RULE: RGB = [206, 203, 196];
const ORANGE: RGB = [181, 71, 0];
const GREEN: RGB = [11, 107, 79];

// Standard PDF fonts cover Western European letters only: say the few signs outside them another way.
const clean = (s: string) =>
  s
    .replaceAll("≥", "at least ")
    .replaceAll("≤", "at most ")
    .replaceAll("≈", "about ")
    .replaceAll("−", "-")
    .replaceAll("‑", "-")
    .replace(/[^\u0000-ÿ–—‘’“”•…]/g, "");

/** `moments`: the shot at its moments. `pair`: the thing to fix, "You" beside "Try this". */
export async function reportPdf(paper: Paper, opts: { title?: string; moments?: PaperPicture[]; pair?: PaperPicture[]; sample?: boolean } = {}): Promise<{ name: string; blob: Blob }> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 48;
  const wide = W - 2 * M;
  let y = M;

  const room = (h: number) => {
    if (y + h <= H - M - 16) return;
    doc.addPage();
    y = M;
  };
  const wrap = (s: string, size: number, width: number, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
    return doc.splitTextToSize(clean(s), width) as string[];
  };
  /** Lines of text at x, each kept whole on its page. Returns where the last one ended. */
  const write = (s: string, o: { size?: number; color?: RGB; bold?: boolean; x?: number; width?: number; after?: number } = {}) => {
    const { size = 11, color = INK, bold = false, x = M, width = wide - (x - M), after = 6 } = o;
    for (const line of wrap(s, size, width, bold)) {
      room(size * 1.4);
      doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(...color);
      doc.text(line, x, y + size);
      y += size * 1.4;
    }
    y += after;
  };
  const rule = (color: RGB = RULE) => {
    doc.setDrawColor(...color).setLineWidth(0.75).line(M, y, W - M, y);
  };
  const heading = (s: string) => {
    y += 14;
    room(64);
    write(s, { size: 15, bold: true, after: 6 });
  };

  doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(...INK).text("Aline", M, y + 11);
  // A name can be long: beside "Aline" on as many lines as it takes, never over it.
  const about = wrap([paper.shot, paper.day, opts.title].filter(Boolean).join(", "), 10, wide - 84);
  doc.setTextColor(...DUST);
  about.forEach((line, i) => doc.text(line, W - M, y + 11 + i * 14, { align: "right" }));
  y += 10 + about.length * 14;
  rule(INK);
  y += 22;
  if (opts.sample) write("A sample made from generated movement, not a real recording.", { size: 10, color: DUST, after: 4 });

  write(paper.verdict, { size: 24, bold: true, after: 8 });
  for (const l of paper.lines) {
    const lines = wrap(l.text, 12, wide - 84, l.word === "Fix");
    room(lines.length * 17);
    if (l.word) {
      doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(...(l.word === "Fix" ? ORANGE : l.word === "Good" ? GREEN : DUST));
      doc.text(l.word, M, y + 12);
    }
    write(l.text, { size: 12, bold: l.word === "Fix", x: l.word ? M + 84 : M, after: 3 });
  }

  /** Pictures in a row, each with its name and a line under it. */
  const row = (pictures: PaperPicture[], w: number) => {
    if (!pictures.length) return;
    const gap = 12;
    const h = w * 1.25;
    room(h + 40);
    pictures.forEach((p, i) => {
      const x = M + i * (w + gap);
      doc.addImage(p.src, "JPEG", x, y, w, h);
      doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...INK).text(clean(p.name), x, y + h + 15);
      if (p.note) {
        doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...DUST);
        doc.text(doc.splitTextToSize(clean(p.note), w) as string[], x, y + h + 28);
      }
    });
    y += h + (pictures.some((p) => p.note) ? 44 : 28);
  };
  y += 14;
  const moments = opts.moments ?? [];
  row(moments, moments.length > 1 ? (wide - 12 * (moments.length - 1)) / moments.length : 190);

  if (paper.plan) {
    const { heading: said, fix, why, first, rest, retest } = paper.plan;
    heading(said);
    write(fix, { size: 12, bold: true, after: why ? 2 : 10 });
    if (why) write(why, { color: DUST, after: 10 });
    // Large on a page of its own; under the shot's moments, as large as the first page has room for.
    const left = (H - M - 16 - y - 44) / 1.25;
    row(opts.pair ?? [], !moments.length ? 210 : left > 110 ? Math.min(150, left) : 150);
    [first, ...rest].forEach((d, i) => {
      room(76);
      write(`${rest.length ? (i === 0 ? "Start here: " : "Then: ") : ""}${d.name}`, { bold: true, after: 1 });
      write(`${DRILL_STEP[d.level ?? 3]}. ${d.constraint}`, { size: 10.5, after: 1 });
      write(`${d.dosage}. Done when: ${d.passCondition}`, { size: 10.5, color: DUST, after: 9 });
    });
    if (retest) write(retest, { size: 10.5, color: DUST });
  }

  if (paper.checks.length && !paper.numbers) {
    heading(paper.graded ? "Every check" : "What was still seen");
    // Two columns, read down the first and then the second.
    const half = Math.ceil(paper.checks.length / 2);
    const [size, tall] = [10.5, 17];
    room(half * tall);
    paper.checks.forEach((c, i) => {
      doc.setFont("helvetica", c.off ? "bold" : "normal").setFontSize(size).setTextColor(...INK);
      doc.text(clean(c.off ? `Fix: ${c.reading}` : c.reading === "Not marked" ? c.name : c.reading), M + (i < half ? 0 : wide / 2), y + (i % half) * tall + size);
    });
    y += half * tall + 6;
  }
  if (paper.checks.length && paper.numbers) {
    heading(paper.graded ? "Every check" : "What was still seen");
    const cols = [M, M + wide * 0.52, M + wide * 0.75];
    const widths = [wide * 0.5, wide * 0.21, wide * 0.25];
    doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...DUST);
    ["", "You", paper.graded ? "Aim for" : ""].forEach((t, i) => doc.text(t, cols[i]!, y + 8));
    y += 14;
    for (const c of paper.checks) {
      const name = wrap(c.off ? `Fix: ${c.reading}` : c.reading === "Not marked" ? c.name : c.reading, 10, widths[0]!, c.off);
      const you = wrap(c.you, 10, widths[1]!);
      const aim = wrap(c.aim, 10, widths[2]!);
      const tall = Math.max(name.length, you.length, aim.length) * 13 + 9;
      room(tall);
      rule();
      const put = (lines: string[], x: number, color: RGB, bold = false) => {
        doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(10).setTextColor(...color);
        doc.text(lines, x, y + 14, { lineHeightFactor: 1.3 });
      };
      put(name, cols[0]!, INK, c.off);
      put(you, cols[1]!, INK);
      put(aim, cols[2]!, DUST);
      y += tall;
    }
    rule();
    y += 6;
  }

  heading("Good to know");
  for (const n of paper.notes) write(n, { size: 10, color: DUST, after: 2 });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...DUST);
    doc.text(clean(paper.version), M, H - 28);
    doc.text(`${i} of ${pages}`, W - M, H - 28, { align: "right" });
  }
  return { name: `aline-${paper.shot.toLowerCase().replaceAll(" ", "-")}-${paper.day.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`, blob: doc.output("blob") };
}
