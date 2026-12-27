// The batter in a report as it plays and as it stands beside another: between two frames nothing is
// made up beyond the way from one to the next, a time finds its frame whatever the recording's rate,
// and two batters side by side are framed alike, so what looks different is the batter.
import { describe, expect, it } from "vitest";
import { frameAtTime } from "@/components/report/use-shot-player";
import { exampleShot } from "@/engine/fixtures/examples";
import { generate } from "@/engine/fixtures/generate";
import { distance, type V3 } from "@/engine/rig";
import { asFilmed, batterTrack, framedAlike, poseAt, reachOf } from "@/lib/batter-track";
import { toScreen } from "@/lib/motion/view";
import { textbookShot } from "@/lib/textbook";

const film = (o: Partial<Parameters<typeof generate>[0]> = {}) =>
  batterTrack(generate({ id: "t", label: "t", statureM: 1.75, durationS: 2, fps: 60, seed: 5, handedness: "right", script: exampleShot("front_foot_defence", { back: 12, head: 24 }), ...o }));
const SIZE = { w: 320, h: 360 };
const JOINTS = ["head", "front_shoulder", "back_shoulder", "front_hip", "back_hip", "front_knee", "back_knee", "front_ankle", "back_ankle", "front_wrist", "back_wrist"] as const;

describe("a time among the frames", () => {
  it("finds its frame, and the way to the next, at an uneven rate", () => {
    const times = [0, 0.03, 0.1, 0.11, 0.2];
    times.forEach((t, i) => expect(frameAtTime(times, t)).toBe(i));
    expect(frameAtTime(times, 0.065)).toBeCloseTo(1.5, 6);
    expect(frameAtTime(times, 0.155)).toBeCloseTo(3.5, 6);
  });

  it("stays on the first and the last frame outside the recording", () => {
    expect(frameAtTime([0.5, 0.6], 0)).toBe(0);
    expect(frameAtTime([0.5, 0.6], 9)).toBe(1);
    expect(frameAtTime([0], 3)).toBe(0);
    // Two pictures given the same time: still a frame, never a division by nothing.
    for (const t of [0, 0.1, 0.15, 0.2]) expect(Number.isFinite(frameAtTime([0, 0.1, 0.1, 0.2], t)), String(t)).toBe(true);
  });
});

describe("the batter between two frames", () => {
  const track = film();

  it("is the frame's own pose on a frame, and halfway is halfway", () => {
    for (const f of [0, 40, 80, track.poses.length - 1]) expect(poseAt(track, f)).toEqual(track.poses[f]);
    const [a, b, mid] = [track.poses[60]!, track.poses[61]!, poseAt(track, 60.5)!];
    for (const j of JOINTS) for (const k of [0, 1, 2] as const) expect(mid[j][k]).toBeCloseTo((a[j][k] + b[j][k]) / 2, 9);
  });

  it("never stretches a limb: no longer between frames than on them", () => {
    const bones = [["front_shoulder", "front_wrist"], ["front_hip", "front_knee"], ["back_knee", "back_ankle"], ["front_hip", "back_hip"]] as const;
    for (let f = 0; f < track.poses.length - 1; f += 3)
      for (const [p, q] of bones) {
        const long = (n: number) => { const s = poseAt(track, n)!; return distance(s[p] as V3, s[q] as V3); };
        expect(long(f + 0.5), `${p} at ${f}`).toBeLessThanOrEqual(Math.max(long(f), long(f + 1)) + 1e-9);
      }
  });

  it("holds the ends, and says so where there is no batter", () => {
    expect(poseAt(track, -4)).toEqual(track.poses[0]);
    expect(poseAt(track, 1e6)).toEqual(track.poses.at(-1));
    expect(poseAt({ poses: [null, null] }, 0.5)).toBeNull();
    // One side seen: that one, never a mix with nothing.
    expect(poseAt({ poses: [track.poses[0]!, null] }, 0.3)).toEqual(track.poses[0]);
    expect(poseAt({ poses: [null, track.poses[1]!] }, 0.8)).toEqual(track.poses[1]);
  });
});

describe("two batters side by side", () => {
  const book = textbookShot("front_foot_defence", "right");
  const pairs = [
    ["the textbook", film(), { track: book.track, frame: 80 }],
    ["a child, smaller in the picture", film(), { track: film({ statureM: 1.35 }), frame: 90 }],
    ["a left-hander", film(), { track: film({ handedness: "left" }), frame: 90 }],
    ["a back-foot defence", film(), { track: film({ script: exampleShot("back_foot_defence") }), frame: 90 }],
  ] as const;

  it.each(pairs)("are the same size, with the front foot in the same place and all of both inside: %s", (_, track, them) => {
    const f = framedAlike({ track, frame: 90 }, them, SIZE)!;
    expect(f.them!.scale).toBe(f.you.scale);
    const [mine, theirs] = [track.poses[90]!, them.track.poses[them.frame]!];
    const [a, b] = [toScreen(f.you, mine.front_ankle), toScreen(f.them!, theirs.front_ankle)];
    expect(Math.abs(a[0] - b[0])).toBeLessThan(0.5);
    for (const [pose, camera] of [[mine, f.you], [theirs, f.them!]] as const)
      for (const j of JOINTS) {
        const [x, y] = toScreen(camera, pose[j]);
        expect(x, j).toBeGreaterThan(0);
        expect(x, j).toBeLessThan(SIZE.w);
        expect(y, j).toBeGreaterThan(0);
        expect(y, j).toBeLessThan(SIZE.h);
      }
  });

  it("show the first one's own picture over the same place the figure is drawn", () => {
    const track = film();
    const f = framedAlike({ track, frame: 90 }, pairs[0][2], SIZE)!;
    const own = asFilmed(track, f.view, SIZE);
    for (const j of JOINTS) {
      const [x, y] = toScreen(f.you, track.poses[90]![j]);
      const [u, v] = toScreen(own, track.poses[90]![j]);
      expect(Math.hypot(x - u, y - v), j).toBeLessThan(6);
    }
  });

  it("are not drawn where one of them wasn't seen", () => {
    const track = film();
    expect(framedAlike({ track, frame: 1e6 }, null, SIZE)).toBeNull();
    expect(framedAlike({ track, frame: 90 }, { track: book.track, frame: 1e6 }, SIZE)).toBeNull();
    expect(framedAlike({ track, frame: 90 }, null, SIZE)!.them).toBeNull();
  });

  it("measure a figure's reach from its front foot", () => {
    const track = film();
    const r = reachOf(track.poses[90]!, asFilmed(track, { x: 0, y: 0, w: 1, h: 1 }, SIZE));
    expect(r.left).toBeLessThan(0);
    expect(r.right).toBeGreaterThan(0);
    expect(r.bottom - r.top).toBeGreaterThan(0.6);
    expect(r.bottom - r.top).toBeLessThan(1.2);
  });
});
