// What to tap at each marking step: the thing itself, with an orange ring where the finger goes.
// On the marking screen and in the guide.

import type { ReactNode } from "react";

const CHALK = "#f4f1e8";
const FAINT = "rgba(244,241,232,0.35)";
const RING = "#ff6a00";
const WILLOW = "#e7d1a2";
const RUBBER = "#6b727b";
const BALL = "#e0452f";

const Frame = ({ children, label }: { children: ReactNode; label: string }) => (
  <svg viewBox="0 0 120 80" className="stage block w-full" role="img" aria-label={label}>
    <path d="M0 70H120" stroke={FAINT} strokeWidth="1" />
    {children}
  </svg>
);
const Tap = ({ x, y, r = 9 }: { x: number; y: number; r?: number }) => <circle cx={x} cy={y} r={r} fill="none" stroke={RING} strokeWidth="3" />;
/** The bat at contact: handle leaning ahead, blade behind it. */
const Bat = () => (
  <g transform="translate(50 10) rotate(14)">
    <path d="M0 0V24" stroke={RUBBER} strokeWidth="4" strokeLinecap="round" />
    <path d="M-5.5 26Q-5.5 22 0 22T5.5 26V54Q5.5 58 0 58T-5.5 54Z" fill={WILLOW} />
  </g>
);

export const MarkHint = {
  stumps: () => (
    <Frame label="Tap the bottom of the stumps, then the top.">
      {[53, 60, 67].map((x) => <path key={x} d={`M${x} 70V24`} stroke={CHALK} strokeWidth="4" strokeLinecap="round" />)}
      <path d="M52 21H60M60.5 21H68" stroke={CHALK} strokeWidth="3" strokeLinecap="round" />
      <Tap x={60} y={68} />
      <Tap x={60} y={23} />
    </Frame>
  ),
  bounce: () => (
    <Frame label="Tap the ball where it hits the pitch.">
      <path d="M112 12Q88 30 66 65" stroke={FAINT} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" fill="none" />
      <path d="M66 65Q46 42 18 34" stroke={FAINT} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" fill="none" />
      <circle cx="66" cy="65" r="5" fill={BALL} />
      <Tap x={66} y={65} r={12} />
    </Frame>
  ),
  contact: () => (
    <Frame label="Tap the ball as it meets the bat.">
      <Bat />
      <circle cx="51" cy="54" r="5" fill={BALL} />
      <Tap x={51} y={54} r={12} />
    </Frame>
  ),
  after: () => (
    <Frame label="Tap the ball a moment after it leaves the bat.">
      <Bat />
      <path d="M56 57Q68 60 78 64" stroke={FAINT} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" fill="none" />
      <circle cx="82" cy="65" r="5" fill={BALL} />
      <Tap x={82} y={65} r={12} />
    </Frame>
  ),
  bat: () => (
    <Frame label="Tap the top hand on the handle, then the toe of the bat.">
      <Bat />
      <Tap x={49} y={14} />
      <Tap x={36} y={65} />
    </Frame>
  ),
};
