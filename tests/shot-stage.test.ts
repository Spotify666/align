// What a report's pictures draw for each age group (the owner, 2026-12-25: "I see too much dissection.
// It should be based on age group"): a child sees the batter and one mark, a teenager and an adult
// the line as well, and the tracked points only when an adult switches them on. And one rule for
// those points: solid where the tracker was sure, faint and dotted where it wasn't, nothing where it
// saw nothing.
import { describe, expect, it, vi } from "vitest";
import { drawShot, turnedCamera, type ShotDrawing } from "@/components/report/shot-stage";
import { th } from "@/engine/registry";
import { J, type CaptureObservation, type ImgPoint } from "@/engine/types";
import { SHOWN, SWITCHES, ageView, readingFor, type AgeView } from "@/lib/age-view";
import { asFilmed, batterTrack, poseAt } from "@/lib/batter-track";
import { sampleAnalysis } from "@/lib/demo";
import { toScreen } from "@/lib/motion/view";
import { fixMark } from "@/lib/shot-mark";
import { AGE_BANDS } from "@/lib/store";
import { SEEN_MIN, SURE_MIN, shotCrop } from "@/lib/viz";

const ORANGE = "#ff6a00";
const CHALK = "#f4f1e8";
type Mark = { how: "stroke" | "fill"; shape: "path" | "disc"; color: string; dash: number[]; at: Array<[number, number]> };

/** A canvas that remembers what was drawn on it. */
function recorder() {
  const marks: Mark[] = [];
  let [at, disc, dash]: [Array<[number, number]>, boolean, number[]] = [[], false, []];
  const images = vi.fn();
  const put = (how: Mark["how"], color: string) => marks.push({ how, shape: disc ? "disc" : "path", color, dash, at: [...at] });
  const ctx = {
    strokeStyle: "", fillStyle: "", lineWidth: 1, globalAlpha: 1, lineCap: "", lineJoin: "",
    beginPath: () => void ([at, disc] = [[], false]),
    moveTo: (x: number, y: number) => void at.push([x, y]),
    lineTo: (x: number, y: number) => void at.push([x, y]),
    arc: (x: number, y: number) => void ([at, disc] = [[[x, y]], true]),
    closePath: () => undefined, save: () => undefined, restore: () => undefined, fillRect: () => undefined,
    setLineDash: (d: number[]) => void (dash = d),
    stroke: () => put("stroke", ctx.strokeStyle),
    fill: () => put("fill", ctx.fillStyle),
    drawImage: images,
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, marks, images };
}

const SIZE = { w: 340, h: 380 };
function draw(key: string, o: Partial<ShotDrawing> = {}, change: (obs: CaptureObservation) => CaptureObservation = (x) => x) {
  const s = sampleAnalysis(key)!;
  const obs = change(s.obs);
  const track = batterTrack(obs);
  const mark = fixMark(s.payload, s.obs);
  const crop = shotCrop(obs)!;
  const paint = vi.fn();
  const r = recorder();
  const frame = o.frame ?? mark?.frame ?? s.payload.events.find((e) => e.type === "contact")!.frame;
  drawShot(r.ctx, { size: SIZE, obs, track, frame, picture: null, view: crop, camera: null, ground: "line", paint, shown: SHOWN.child, mark, ...o });
  const pose = poseAt(track, frame)!;
  const on = (j: "head" | "front_shoulder" | "front_knee" | "front_ankle") => toScreen(asFilmed(track, crop, SIZE), pose[j]);
  return { ...r, paint, obs, mark, line: (["front_ankle", "front_knee", "front_shoulder", "head"] as const).map(on) };
}
const theLine = (marks: Mark[]) => marks.filter((m) => m.color === ORANGE && m.shape === "path" && m.at.length === 4);
const points = (marks: Mark[]) => marks.filter((m) => m.color === CHALK && (m.shape === "disc" || m.at.length === 2));
const rings = (marks: Mark[]) => marks.filter((m) => m.color === ORANGE && m.shape === "disc" && m.how === "stroke");

const SAMPLES = ["valid_ffd", "valid_bfd", "front_on_ffd", "left_handed"];

describe("what each age group's picture draws", () => {
  it.each(SAMPLES)("under 13: the whole batter and one mark, nothing over their body (%s)", (key) => {
    const d = draw(key);
    expect(d.paint).toHaveBeenCalledTimes(1);
    expect(theLine(d.marks)).toHaveLength(0);
    expect(points(d.marks)).toHaveLength(0);
    expect(rings(d.marks)).toHaveLength(d.mark ? 1 : 0);
    expect(SWITCHES.child).toHaveLength(0);
  });

  it.each(SAMPLES)("13 to 18, and adults before they switch anything on: the line as well, and no points (%s)", (key) => {
    const drawn = (["teen", "adult"] as AgeView[]).map((age) => draw(key, { shown: SHOWN[age] }));
    for (const d of drawn) {
      expect(d.paint).toHaveBeenCalledTimes(1);
      const [line] = theLine(d.marks);
      expect(theLine(d.marks)).toHaveLength(1);
      // Through the batter's own front foot, front knee, front shoulder and head.
      line!.at.forEach(([x, y], i) => expect(Math.hypot(x - d.line[i]![0], y - d.line[i]![1])).toBeLessThan(0.01));
      expect(points(d.marks)).toHaveLength(0);
    }
    expect(drawn[1]!.marks).toEqual(drawn[0]!.marks);
  });

  it("shows the mark on its own frame and no other", () => {
    const { mark } = draw("valid_ffd");
    expect(mark).not.toBeNull();
    expect(rings(draw("valid_ffd", { frame: mark!.frame + 1 }).marks)).toHaveLength(0);
    expect(rings(draw("valid_ffd", { frame: mark!.frame }).marks)).toHaveLength(1);
  });

  it("draws over the clip's own picture, never a figure on top of the batter", () => {
    const image = {} as CanvasImageSource;
    const d = draw("valid_ffd", { picture: { image, w: 1920, h: 1080 }, shown: SHOWN.teen });
    expect(d.images).toHaveBeenCalledTimes(1);
    expect(d.paint).not.toHaveBeenCalled();
    expect(theLine(d.marks)).toHaveLength(1);
  });

  it("points no arrow across the picture when the move goes toward the eye", () => {
    const s = sampleAnalysis("valid_ffd")!;
    const arrow = (yaw: number) => draw("valid_ffd", { camera: turnedCamera(batterTrack(s.obs), SIZE, { yaw, pitch: 0 }) }).marks.some((m) => m.color === ORANGE && m.how === "fill" && m.shape === "path");
    expect(arrow(0)).toBe(true);
    // From the bowler's end, "forward" comes straight out of the picture: only the ring is left.
    expect(arrow(90)).toBe(false);
  });
});

describe("the tracked points, for whoever switches them on or has no 3D", () => {
  const ALL = { ...SHOWN.adult, points: true };
  const sure = (j: number, c: number) => (obs: CaptureObservation) => ({ ...obs, body: obs.body.map((row) => row.map((q, i): ImgPoint => (i === j && q ? [q[0], q[1], c] : q))) });

  it("are solid only where the engine itself uses them", () => {
    expect(SURE_MIN).toBe(th("tracking.joint_min_conf"));
    expect(SEEN_MIN).toBeGreaterThan(0);
    expect(SEEN_MIN).toBeLessThan(SURE_MIN);
  });

  it("are drawn faint and dotted where the tracker was unsure, and not at all where it saw nothing", () => {
    // The back knee: two bones meet there, and it is no part of the line.
    const knee = J.right_knee;
    const count = (c: number) => {
      const { marks } = draw("valid_ffd", { shown: ALL }, sure(knee, c));
      return { solid: points(marks).filter((m) => m.shape === "path" && !m.dash.length).length, dotted: marks.filter((m) => m.shape === "path" && m.dash.length && m.at.length === 2).length };
    };
    const [seen, unsure, unseen] = [count(0.9), count((SEEN_MIN + SURE_MIN) / 2), count(SEEN_MIN / 2)];
    expect(seen.dotted).toBe(0);
    expect(unsure).toEqual({ solid: seen.solid - 2, dotted: 2 });
    expect(unseen).toEqual({ solid: seen.solid - 2, dotted: 0 });
  });

  it("stand in for the batter only where the device can't draw one", () => {
    expect(points(draw("valid_ffd", { paint: null }).marks).length).toBeGreaterThan(8);
    // Still on its way: nothing flashes up first.
    expect(points(draw("valid_ffd", { paint: undefined }).marks)).toHaveLength(0);
  });
});

describe("whose picture it is", () => {
  it("follows the batter's age group, and no age reads as 13 to 18", () => {
    expect(Object.fromEntries(AGE_BANDS.map((b) => [b.id, ageView(b.id)]))).toEqual({ u13: "child", "13_15": "teen", "16_18": "teen", adult: "adult", masters: "adult" });
    expect(ageView(null)).toBe("teen");
  });

  it("gives a child the plainest words whatever level is chosen", () => {
    for (const level of [null, "beginner", "amateur", "professional"] as const) expect(readingFor("child", level)).toBe("simple");
    expect(readingFor("adult", "professional")).toBe("detailed");
  });
});
