// Home's picture of what Aline reads: the owner's filmed front-foot defence, played by the batter
// (components/common/batter-shot.tsx), beside what Aline said of that clip.

import type { ReactNode } from "react";
import { BatterShot } from "@/components/common/batter-shot";
import { AnswerLines, type AnswerLine } from "@/components/report/answer";

/** What Aline read on this clip, in the words a report uses. */
const READ: AnswerLine[] = [
  { kind: "good", text: "The front knee bent." },
  { kind: "good", text: "A good step to the ball." },
  { kind: "fix", text: "The front shoulder came a little late." },
];

export function MotionFigure({ children }: { children: ReactNode }) {
  return (
    <>
      <div>
        {children}
        <AnswerLines lines={READ} className="mt-6 max-lg:hidden" />
      </div>
      <div className="mx-auto w-full max-w-sm">
        <BatterShot />
        <AnswerLines lines={READ} className="mt-4 lg:hidden" />
      </div>
    </>
  );
}
