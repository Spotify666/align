// How Aline works, in three pictures and a word each (the owner, 2026-12-27, of the landing page: "Visual cues and
// keeping it concise should do the job. Not info dump"). The batter is the one above them, stopped on his three moments
// (scripts/batter/stills.mjs); what is drawn over him stands on his own joints.

import type { CSSProperties } from "react";
import { FILMED, HOME_VIEW as camera } from "@/lib/motion/moving";
import { toScreen } from "@/lib/motion/view";

const [, down, contact] = FILMED.moments.map((m) => FILMED.poseAt(m.t));
const at = (joint: Parameters<typeof toScreen>[1]) => toScreen(camera, joint);
const line = [contact!.head, contact!.front_shoulder, contact!.front_knee, contact!.front_foot].map(at);
const knee = at(contact!.front_knee);
/** The front toe where he stood, and where it lands. */
const [stood, lands] = [at(FILMED.poseAt(FILMED.from).front_foot), at(down!.front_foot)];
const { W, H, groundY } = camera;
/** The part of the home page's picture shown here: a little closer to him, with room under him for the arrow. */
const BOX = { x: 32, y: 6, w: W - 64, h: H + 26 };
const [left, right, top, bottom] = [BOX.x + 6, BOX.x + BOX.w - 6, BOX.y + 6, BOX.y + BOX.h - 34];

/** The corners of a phone's picture, and its record light. */
const Filming = () => (
  <g fill="none" stroke="var(--fg)" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round">
    {([[left, top, 1, 1], [right, top, -1, 1], [left, bottom, 1, -1], [right, bottom, -1, -1]] as const).map(([x, y, across, down]) => (
      <path key={`${x} ${y}`} d={`M${x} ${y + 36 * down}V${y}h${36 * across}`} />
    ))}
    <circle cx={right - 26} cy={top + 26} r={9} fill="var(--fg)" stroke="none" />
  </g>
);
/** The line Aline reads, and the one thing to fix ringed. */
const Seeing = () => (
  <g fill="none" stroke="var(--brand)" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round">
    <polyline points={line.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")} />
    <circle cx={knee[0]} cy={knee[1]} r={34} />
  </g>
);
/** The step to practise: from where the front foot stood to where it is to land. */
const Practising = () => (
  <g fill="none" stroke="var(--fg)" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round">
    <path d={`M${stood[0].toFixed(1)} ${groundY + 24}H${(lands[0] - 12).toFixed(1)}m-14-12 14 12-14 12`} />
    <path d={`M${lands[0].toFixed(1)} ${groundY + 10}v28`} />
  </g>
);

const PICTURES = [
  { word: "Film", still: "backlift", says: "A phone filming a batter from the side", over: <Filming /> },
  { word: "See", still: "contact", says: "The batter's line, with the one thing to fix ringed", over: <Seeing /> },
  { word: "Practise", still: "foot-down", says: "An arrow showing the step to practise", over: <Practising /> },
] as const;

export function InPictures() {
  return (
    <ol className="grid grid-cols-3 gap-x-3 gap-y-8 big:grid-cols-1 sm:gap-x-10">
      {PICTURES.map(({ word, still, says, over }) => (
        <li key={word} className="text-center">
          <div role="img" aria-label={says} className="relative mx-auto max-w-64 overflow-hidden" style={{ aspectRatio: `${BOX.w} / ${BOX.h}` }}>
            <div
              className="in-picture absolute"
              style={{ width: `${(100 * W) / BOX.w}%`, height: `${(100 * H) / BOX.h}%`, left: `${(-100 * BOX.x) / BOX.w}%`, top: `${(-100 * BOX.y) / BOX.h}%`, "--dark": `url(/art/batter/${still}-dark.webp)`, "--light": `url(/art/batter/${still}-light.webp)`, "--left-dark": `url(/art/batter/${still}-left-dark.webp)`, "--left-light": `url(/art/batter/${still}-left-light.webp)` } as CSSProperties}
            />
            <svg viewBox={`${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`} className="absolute inset-0 h-full w-full" aria-hidden focusable="false">{over}</svg>
          </div>
          <p className="display mt-3 text-xl sm:text-3xl">{word}</p>
        </li>
      ))}
    </ol>
  );
}
