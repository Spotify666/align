// Draws a film of a batter whose every movement is known: the batter in kit (components/model/batter-scene.ts)
// playing a generated shot, from any camera position, for either hand, with a standing fielder or a
// hand-held camera if asked. Runs in a browser page (make.mjs records it); used only to test the app
// from a video file to its answer (scripts/checks/answers.mjs). Nobody's footage, and not a stand-in
// for real batters: it says whether the whole path keeps hold of a known answer, not whether the
// answer is right for a real person.
import { createBatterScene } from "@/components/model/batter-scene";
import { bfdScript, cutScript, driveScript, ffdScript, halfDriveScript, pullScript } from "@/engine/fixtures";
import { generate, type ShotScript } from "@/engine/fixtures/generate";
import type { CaptureObservation } from "@/engine/types";
import { batterTrack, poseAt, standsAt } from "@/lib/batter-track";
import { cameraFor, toScreen, type Camera } from "@/lib/motion/view";
import { textbookShot } from "@/lib/textbook";

export interface FilmSpec {
  shot: "textbook_ffd" | "ffd" | "textbook_bfd" | "bfd" | "drive" | "half_drive" | "pull" | "cut" | "sweep" | "leave" | "none";
  /** The generator's own options for the shot (a fault put in on purpose). */
  with?: Record<string, number>;
  hand?: "right" | "left";
  /** Degrees round the batter: 0 from their off side, 180 from the leg side, 90 from the bowler's end, -90 from behind. */
  yaw?: number;
  pitch?: number;
  w?: number;
  h?: number;
  /** The batter's standing height as a share of the picture's. */
  size?: number;
  /** Still seconds before and after the shot, and how many balls are played. */
  lead?: number;
  tail?: number;
  balls?: number;
  /** How far a hand-held camera wanders, as a share of the picture. */
  shake?: number;
  /** Someone else standing in the picture. */
  others?: boolean;
  stature?: number;
}

type Key<T> = Array<[number, T]>;
type V3 = [number, number, number];
/** The generator brings the hands to the ball when they meet: here they never do within the film. */
const NOT_PLAYED: ShotScript["ball"] = { ...ffdScript().ball, releaseT: 9, visible: false };
/** A sweep: a long stride, the back knee to the ground, the bat swung flat across the front pad. */
function sweepScript(): ShotScript {
  const base = ffdScript({ stride: 0.72 });
  const hands: Key<V3> = [[0, [0.98, 0.92, 0.26]], [0.5, [0.98, 0.92, 0.26]], [0.7, [1.2, 1.12, 0.5]], [0.92, [1.75, 0.72, 0.35]], [1.05, [1.6, 0.86, -0.35]], [1.2, [1.35, 1.05, -0.55]], [2, [1.35, 1.05, -0.55]]];
  const batDir: Key<V3> = [[0, [-0.22, -0.97, 0]], [0.5, [-0.22, -0.97, 0]], [0.7, [-0.4, 0.8, 0.45]], [0.92, [0.35, -0.4, 0.85]], [1.05, [0.25, 0.1, -0.96]], [1.2, [-0.5, 0.5, -0.7]], [2, [-0.5, 0.5, -0.7]]];
  return {
    ...base,
    hipC: [[0, [0.95, 0.88, 0.02]], [0.5, [0.95, 0.88, 0.02]], [0.78, [1.3, 0.62, 0.02]], [0.9, [1.36, 0.5, 0.02]], [2, [1.36, 0.5, 0.02]]],
    lean: [[0, 8], [0.5, 8], [0.84, 34], [2, 30]],
    shoulderYaw: [[0, 0], [0.7, 5], [0.95, 45], [2, 60]],
    hipYaw: [[0, 0], [0.7, 5], [0.95, 30], [2, 40]],
    hands,
    batDir,
    backKneeDrop: [[0, 0], [0.6, 0], [0.85, 0.3], [2, 0.3]],
    ball: { ...base.ball, contactF: 2.0, contactU: 0.42, exit: [-1.5, 0.8, -18] },
  };
}
/** The ball left alone: a stride across, the bat lifted high and out of the way until it has gone by. */
function leaveScript(): ShotScript {
  const base = ffdScript({ stride: 0.5, lean: 12, headFwd: 0.05 });
  return {
    ...base,
    hands: [[0, [0.98, 0.92, 0.26]], [0.5, [0.98, 0.92, 0.26]], [0.75, [1.05, 1.35, 0.25]], [0.95, [1.05, 1.55, 0.2]], [2, [1.05, 1.52, 0.2]]],
    batDir: [[0, [-0.22, -0.97, 0]], [0.5, [-0.22, -0.97, 0]], [0.75, [-0.45, 0.87, 0.2]], [0.95, [-0.3, 0.94, 0.15]], [2, [-0.3, 0.94, 0.15]]],
    ball: NOT_PLAYED,
  };
}
/** Waiting for a ball that isn't bowled: the stance, the bat lifted a little and set down again. */
function waitScript(): ShotScript {
  const s = ffdScript();
  const still = <T>(keys: Key<T>): Key<T> => [[0, keys[0]![1]], [2, keys[0]![1]]];
  return {
    ...s,
    frontAnkle: still(s.frontAnkle), backAnkle: still(s.backAnkle), hipC: still(s.hipC), lean: still(s.lean), sideLean: still(s.sideLean), shoulderYaw: still(s.shoulderYaw), hipYaw: still(s.hipYaw), headFwd: still(s.headFwd),
    hands: [[0, [0.98, 0.92, 0.26]], [0.5, [0.98, 0.92, 0.26]], [0.8, [1.0, 1.02, 0.26]], [1.1, [0.98, 0.92, 0.26]], [2, [0.98, 0.92, 0.26]]],
    batDir: [[0, [-0.22, -0.97, 0]], [0.5, [-0.22, -0.97, 0]], [0.8, [-0.45, -0.88, 0]], [1.1, [-0.22, -0.97, 0]], [2, [-0.22, -0.97, 0]]],
    ball: NOT_PLAYED,
  };
}
const SCRIPTS: Record<Exclude<FilmSpec["shot"], "textbook_ffd" | "textbook_bfd">, (v?: Record<string, number>) => ShotScript> = {
  ffd: (v) => ffdScript(v as Parameters<typeof ffdScript>[0]),
  bfd: (v) => bfdScript(v), drive: driveScript, half_drive: halfDriveScript, pull: pullScript, cut: cutScript, sweep: sweepScript, leave: leaveScript, none: waitScript,
};

const EVERY = 60;
/** The movement, and the moment (seconds into it) the bat meets the ball. */
function shotOf(spec: FilmSpec): { obs: CaptureObservation; contact: number } {
  const hand = spec.hand ?? "right";
  if (spec.shot === "textbook_ffd" || spec.shot === "textbook_bfd") {
    const { obs, payload } = textbookShot(spec.shot === "textbook_ffd" ? "front_foot_defence" : "back_foot_defence", hand);
    return { obs, contact: obs.t[payload.events.find((e) => e.type === "contact")!.frame]! / 1000 };
  }
  let contact = 0;
  const obs = generate({
    statureM: spec.stature ?? 1.75, durationS: 2, fps: EVERY, seed: 5, noise: 0, id: JSON.stringify(spec), label: "Film", handedness: hand, include3d: true,
    script: SCRIPTS[spec.shot](spec.with),
    onFrame: (_t, _world, _bat, _ball, contactT) => void (contact = contactT),
  });
  return { obs, contact };
}

declare global {
  interface Window {
    /** Sets the film up; `starts` and `hits` are when each ball's movement begins and when bat meets ball, in seconds of the film. */
    film: (spec: FilmSpec) => Promise<{ seconds: number; w: number; h: number; starts: number[]; hits: number[] }>;
    frameAt: (t: number) => string;
    /** Where each joint really is in the picture at a moment (shares of it), by the batter's own left and right. */
    jointsAt: (t: number) => Record<string, [number, number]>;
  }
}

window.film = async (spec) => {
  const [W, H] = [spec.w ?? 1280, spec.h ?? 720];
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [W, H];
  const ctx = canvas.getContext("2d")!;
  const scene = createBatterScene(null, { light: true, sharp: 1 })!;
  const { obs, contact } = shotOf(spec);
  const track = batterTrack(obs);
  const frames = obs.t.length;
  const one = (obs.t[frames - 1]! + obs.t[1]!) / 1000;
  const [lead, tail, balls] = [spec.lead ?? 1.2, spec.tail ?? 1, spec.balls ?? 1];
  const seconds = lead + balls * one + (balls - 1) * 1.6 + tail;
  const yaw = spec.yaw ?? 0;
  const along = Math.abs(Math.cos((yaw * Math.PI) / 180)) < 0.5;
  const scale = (spec.size ?? (W > H ? 0.62 : 0.5)) * H;
  const groundY = H * (W > H ? 0.84 : 0.78);
  const stand = standsAt(track);
  const cam: Camera = cameraFor({ W, H, scale, groundY, yaw, pitch: spec.pitch ?? 0, centre: [stand[0] + (along ? 0 : 0.15), stand[1]], flip: track.flip });

  const back = document.createElement("canvas");
  [back.width, back.height] = [Math.round(W * 1.2), Math.round(H * 1.2)];
  {
    // Sky, trees, grass and the pitch, a little larger than the picture so the camera can wander.
    const b = back.getContext("2d")!;
    const [ox, oy] = [W * 0.1, H * 0.1];
    b.translate(ox, oy);
    b.fillStyle = "#a9c4d8"; b.fillRect(-ox, -oy, W * 1.2, H * 1.2);
    b.fillStyle = "#44603b"; b.fillRect(-ox, H * 0.42, W * 1.2, H * 0.12);
    for (let i = 0; i < 48; i++) { b.beginPath(); b.fillStyle = i % 2 ? "#3a5533" : "#4c6b41"; b.arc(-ox + (i * W * 1.2) / 46, H * 0.43 + ((i * 37) % 11), 0.047 * H + ((i * 53) % 19), 0, 7); b.fill(); }
    b.fillStyle = "#6f9a4e"; b.fillRect(-ox, H * 0.54, W * 1.2, H * 0.6);
    for (let i = 0; i < 420; i++) { b.fillStyle = i % 2 ? "rgba(40,70,25,0.25)" : "rgba(190,215,140,0.18)"; b.fillRect(-ox + ((i * 97.3) % (W * 1.2)), H * 0.55 + ((i * 53.7) % (H * 0.55)), 14, 2); }
    b.fillStyle = "#c9b48a";
    if (!along) b.fillRect(-ox, groundY - H * 0.05, W * 1.2, H * 0.11);
    else { b.beginPath(); b.moveTo(W * 0.4, H * 0.55); b.lineTo(W * 0.6, H * 0.55); b.lineTo(W * 0.85, H * 1.1); b.lineTo(W * 0.15, H * 1.1); b.fill(); }
    b.lineWidth = scale * 0.02;
    b.strokeStyle = "#e8d6ae";
    for (const a of [-0.06, 0, 0.06]) {
      const [x, y] = toScreen(cam, [stand[0] - 0.5, 0, stand[1] + a]);
      const [x2, y2] = toScreen(cam, [stand[0] - 0.5, 0.41, stand[1] + a]);
      b.beginPath(); b.moveTo(x, y); b.lineTo(x2, y2); b.stroke();
    }
  }
  // Someone else, standing in their own stance further back, never moving much.
  const other = spec.others ? createBatterScene(null, { light: true, sharp: 1 })! : null;
  const waiting = spec.others ? poseAt(batterTrack(shotOf({ shot: "none", stature: 1.7 }).obs), 0) : null;
  if (waiting) {
    delete waiting.bat_handle;
    delete waiting.bat_toe;
  }

  const wandered = (t: number) => [1, 2].map((k) => (spec.shake ?? 0) * (k === 1 ? W : H) * (Math.sin(t * 1.7 + k) * 0.6 + Math.sin(t * 4.3 + 2 * k) * 0.3 + Math.sin(t * 9.1 + 3 * k) * 0.1)) as [number, number];
  /** The batter at a moment of the film: which ball it belongs to, and where in it. */
  const standing = (t: number) => {
    const gap = one + 1.6;
    const k = Math.max(0, Math.min(balls - 1, Math.floor((t - lead) / gap)));
    const at = Math.max(0, Math.min(one, t - lead - k * gap));
    const i = (at / one) * frames;
    const pose = poseAt(track, Math.min(frames - 1, i));
    // A person waiting is never quite still.
    const lift = at === 0 || at >= one ? 0.004 * Math.sin(t * 2.1) : 0;
    const alive = pose && (Object.fromEntries(Object.entries(pose).map(([j, p]) => [j, /ankle|heel|foot|toe/.test(j) || !Array.isArray(p) ? p : [p[0] + lift, p[1] + lift * 0.5, p[2]]])) as typeof pose);
    return { alive, at, i };
  };
  window.jointsAt = (t) => {
    const { alive } = standing(t);
    const [dx, dy] = wandered(t);
    const [front, rear] = (spec.hand ?? "right") === "right" ? ["left", "right"] : ["right", "left"];
    return Object.fromEntries(Object.entries(alive ?? {}).flatMap(([j, p]) => {
      if (!p || j === "bat_face") return [];
      const [x, y] = toScreen(cam, p as V3);
      return [[j.replace("front_", `${front}_`).replace("back_", `${rear}_`).replace(/^head$/, "nose"), [(x + dx) / W, (y + dy) / H] as [number, number]]];
    }));
  };
  if (!(await scene.ready) || (other && !(await other.ready))) throw new Error("the batter couldn't be fetched");
  window.frameAt = (t) => {
    const [dx, dy] = wandered(t);
    ctx.setTransform(1, 0, 0, 1, dx, dy);
    ctx.drawImage(back, -W * 0.1, -H * 0.1);
    if (other && waiting) {
      const sway: typeof waiting = JSON.parse(JSON.stringify(waiting));
      const far = cameraFor({ W, H, scale: scale * 0.8, groundY: groundY - H * 0.03, yaw: yaw + 90, pitch: 0, centre: [stand[0], stand[1]], flip: 1 });
      other.draw(sway, far, null, false);
      ctx.drawImage(other.canvas, -W * 0.33, 0, W, H);
    }
    const { alive, at, i } = standing(t);
    if (alive) {
      scene.draw(alive, cam, null, false);
      ctx.drawImage(scene.canvas, 0, 0, W, H);
    }
    const ball = at > 0 && at < one ? track.ball[Math.min(frames - 1, Math.round(i))] : null;
    if (ball) { const [x, y] = toScreen(cam, ball); ctx.fillStyle = "#a3201a"; ctx.beginPath(); ctx.arc(x, y, scale * 0.021, 0, 7); ctx.fill(); }
    return canvas.toDataURL("image/jpeg", 0.95);
  };
  const starts = Array.from({ length: balls }, (_, k) => lead + k * (one + 1.6));
  return { seconds, w: W, h: H, starts, hits: spec.shot === "none" || spec.shot === "leave" ? [] : starts.map((s) => s + contact) };
};
document.title = "ready";
