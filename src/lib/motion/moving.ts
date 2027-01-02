// A shot Aline can play on its batter: its moments, what to look for between them, and the pose at any time. The one
// the owner filmed is here; the examples made from it are in all.ts. Everything was worked out beforehand
// (scripts/motion/examples.mjs): a phone only reads. Read by no part of the analysis.

import { reader } from "@/engine/fixtures/kept";
import type { Pose } from "@/engine/pose-model";
import filmed from "./filmed.json";
import { built } from "../batter-build";
import { cameraFor, framing } from "./view";

export type ShotInMotion = "front_foot_defence" | "back_foot_defence" | "drive";

export interface Phase {
  label: string;
  cue: string;
}
export interface Moving {
  id: string;
  name: string;
  /** Filmed (one camera, so it is seen from where that camera stood), or an example, seen from anywhere. */
  filmed: boolean;
  /** When it starts and ends, on its own clock (seconds). */
  from: number;
  to: number;
  moments: ReadonlyArray<{ id: string; label: string; t: number }>;
  phaseAt: (t: number) => Phase;
  /** The batter at a time, on the drawn body's own bones (lib/batter-build.ts). */
  poseAt: (t: number) => Pose;
}

const MOMENTS = [["backlift_top", "Top of the backlift"], ["foot_down", "Foot down"], ["contact", "Contact"]] as const;
/** What to look for up to the top of the backlift, from there to the ball, and after it. */
const PHASES: Record<ShotInMotion, readonly [Phase, Phase, Phase]> = {
  front_foot_defence: [
    { label: "Backlift", cue: "The hands lift the bat as the weight starts forward." },
    { label: "Stride", cue: "The front foot goes to the ball, head and front shoulder leading; the bat comes down." },
    { label: "Contact", cue: "Front knee bent, head over the front foot, the bat angled down beside the pad, held." },
  ],
  back_foot_defence: [
    { label: "Backlift", cue: "The hands lift the bat; the back foot starts back and across." },
    { label: "Back and across", cue: "Weight onto the back foot, head over it, the bat comes down straight." },
    { label: "Contact", cue: "Tall over the back foot, top hand in control, the ball played down under the eyes." },
  ],
  drive: [
    { label: "Backlift", cue: "The bat goes up as the front foot starts toward the ball." },
    { label: "Swing", cue: "Head over the front knee, the bat swings through straight." },
    { label: "Follow-through", cue: "The arms and bat carry on toward the target." },
  ],
};

export function moving(id: string, name: string, shot: ShotInMotion, o: { filmed: boolean; from: number; to: number; at: Record<(typeof MOMENTS)[number][0], number>; poseAt: Moving["poseAt"] }): Moving {
  const { filmed, from, to } = o;
  return {
    id, name, filmed, from, to,
    poseAt: (t) => built(o.poseAt(t)).pose,
    moments: MOMENTS.map(([key, label]) => ({ id: key, label, t: o.at[key] })),
    phaseAt: (t) => PHASES[shot][t < o.at.backlift_top ? 0 : t < o.at.contact ? 1 : 2],
  };
}
/** The owner's front-foot defence, as filmed. */
export const FILMED: Moving = (() => {
  const s = filmed.shots.front_foot_defence;
  return moving("filmed", "A real front-foot defence", "front_foot_defence", { filmed: true, from: s.from, to: s.from + (s.poses.length - 1) * filmed.every, at: s.moments, poseAt: reader(filmed, "front_foot_defence") });
})();

/** The whole of a shot, a few poses a second: enough to say how much room it needs. */
export const wholeOf = (m: Moving): Pose[] => Array.from({ length: Math.ceil((m.to - m.from) / 0.05) + 1 }, (_, i) => m.poseAt(Math.min(m.to, m.from + i * 0.05)));
const HOME = { W: 360, H: 380 } as const;
const HOME_CAMERA = { ...HOME, ...framing(wholeOf(FILMED), HOME, 0), yaw: 0, pitch: 0 };
/** The home page's picture of the filmed shot, from where it was filmed. */
export const HOME_VIEW = cameraFor(HOME_CAMERA);
/** The same for a left-hander: built from their own sides (the front hand is the right one), seen from their own off side. */
export const HOME_VIEWS = { right: HOME_VIEW, left: cameraFor({ ...HOME_CAMERA, flip: -1 }) } as const;
