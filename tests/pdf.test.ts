import { jsPDF } from "jspdf";
import { describe, expect, it } from "vitest";
import { SAMPLE_ORDER, sampleAnalysis } from "@/lib/demo";
import { forDisplay } from "@/lib/display-text";
import { reportPdf, type PaperPicture } from "@/lib/pdf";
import { reportOnPaper } from "@/lib/report-paper";

// The PDF a batter keeps or hands to a coach: whatever the shot, the reader's age and the name they
// gave it, every line is inside the page's margins and none is printed over another. Read back from
// the file itself, not from what was meant to be written.

interface Line {
  page: number;
  text: string;
  size: number;
  left: number;
  right: number;
  /** Its baseline, from the bottom of the page, as a PDF counts. */
  up: number;
}

async function linesOf(blob: Blob): Promise<Line[]> {
  const raw = Buffer.from(await blob.arrayBuffer()).toString("latin1");
  const measure = new jsPDF({ unit: "pt", format: "a4" });
  const lines = [...raw.matchAll(/stream\n([\s\S]*?)endstream/g)]
    .filter((s) => / Tj/.test(s[1]!))
    .flatMap((s, page) =>
      [...s[1]!.matchAll(/BT\s+\/F(\d+) ([\d.]+) Tf\s+([\d.]+) TL[\s\S]*?([\d.-]+) ([\d.-]+) Td\s([\s\S]*?)\nET\n/g)].flatMap(([, font, size, leading, x, y, said]) => {
        // Helvetica is the file's first font, its bold the second.
        measure.setFont("helvetica", font === "2" ? "bold" : "normal").setFontSize(Number(size));
        return [...said!.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m, i) => {
          const text = m[1]!.replace(/\\(.)/g, "$1");
          return { page, text, size: Number(size), left: Number(x), right: Number(x) + measure.getTextWidth(text), up: Number(y) - i * Number(leading) };
        });
      }),
    );
  expect(lines.length, "a line in the file this doesn't read").toBe(raw.match(/\) Tj/g)?.length);
  return lines;
}

const [W, H, M] = [595.28, 841.89, 48];
/** Lines that leave the page's margins, and pairs printed over each other. */
function faults(lines: Line[]): string[] {
  const out = lines.filter((l) => l.left < M - 1 || l.right > W - M + 1 || l.up < 20 || l.up > H - 40).map((l) => `off the page: ${l.text}`);
  lines.forEach((a, i) => {
    for (const b of lines.slice(i + 1))
      if (a.page === b.page && Math.abs(a.up - b.up) < 0.8 * Math.min(a.size, b.size) && a.left < b.right + 6 && b.left < a.right + 6) out.push(`over each other: ${a.text} / ${b.text}`);
  });
  return out;
}

/** The smallest thing a JPEG can be: the words' places depend on a picture's size on paper, not on what it shows. */
const DOT = `data:image/jpeg;base64,${Buffer.from("ffd8ffc0000b080001000101011100ffd9", "hex").toString("base64")}`;
const pictures = (names: string[], note?: string): PaperPicture[] => names.map((name, i) => ({ src: DOT, name, note: i === names.length - 1 ? note : undefined }));
const made = async (key: string, age: "child" | "teen" | "adult", title?: string) => {
  const { payload, obs } = sampleAnalysis(key)!;
  const paper = reportOnPaper(forDisplay(payload), { age, level: age === "adult" ? "detailed" : age === "child" ? "simple" : "plain", mediaKind: obs.media.kind });
  const moments = obs.media.kind === "photo" ? ["Contact"] : ["Backlift", "Foot down", "Contact"];
  return linesOf((await reportPdf(paper, { title, sample: true, moments: pictures(moments), pair: paper.plan ? pictures(["You", "Try this"], "“Try this” is a drawing, not a real player.") : [] })).blob);
};

describe("the PDF of a report", () => {
  it.each(SAMPLE_ORDER)("%s: every line in its place, at every age", async (key) => {
    for (const age of ["child", "teen", "adult"] as const) {
      const lines = await made(key, age);
      expect(lines.length).toBeGreaterThan(5);
      expect(faults(lines), age).toEqual([]);
    }
  });

  it.each([
    ["the longest name there can be", "Saturday nets with Sam, ".repeat(5)],
    ["a name that is one long word", "w".repeat(120)],
  ])("%s wraps beside Aline's", async (_, title) => {
    const lines = await made("valid_ffd", "adult", title);
    expect(faults(lines)).toEqual([]);
    const aline = lines.find((l) => l.text === "Aline")!;
    expect(lines.filter((l) => l.page === 0 && l.left > aline.right && l.up <= aline.up && l.up > aline.up - 40).length).toBeGreaterThan(1);
  });
});
