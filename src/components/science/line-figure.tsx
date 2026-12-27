import { instrument, pitchLines, type HeroData } from "@/lib/hero-geometry";

const W = 640;
const H = 440;
const SAID = { in_line: "in line over the front foot", behind: "behind the line", ahead: "ahead of the line" } as const;

/**
 * The line as Aline reads it, drawn to scale from the side and not as a picture of a person: the
 * ground and stumps, both feet, the bat and ball, both arms to their hands, and the head, front
 * shoulder and front knee above the front foot, each with the range it should be in. Every
 * position and range is what the engine measured on one generated example, including what is out
 * of line in it. Drawn when the site is built: a still, nothing to download or play.
 */
export function LineFigure({ data }: { data: HeroData }) {
  const m = instrument(data, data.contact, W, H);
  // The names stand in one column, clear of the arms and the bat.
  const names = Math.max(...m.parts.flatMap((p) => p.range), ...m.arms.flatMap((a) => a.points.map((p) => p[0]))) + 18;
  // Each beside its own part, and never on each other where two parts are nearly level.
  const rows = m.parts.reduce<number[]>((ys, p) => [...ys, Math.max(p.at[1] + 7, (ys.at(-1) ?? -Infinity) + 26)], []);
  const pts = (xs: Array<[number, number]>) => xs.map((p) => p.map((v) => Math.round(v * 10) / 10).join(",")).join(" ");
  return (
    <figure>
      <svg viewBox={`78 108 ${Math.max(W - 68, names + 72)} ${H - 120}`} className="w-full" role="img" aria-label={`The line at contact. ${m.parts.map((p) => `${p.name} ${SAID[p.state]}`).join(". ")}.`}>
        {pitchLines(undefined, W, H).map(([x1, y1, x2, y2], i) => (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--line-strong)" />
        ))}
        <line x1={m.plumb.x} y1={m.groundY} x2={m.plumb.x} y2={m.plumb.top} stroke="var(--line-strong)" strokeDasharray="3 5" />
        {m.parts.map((p, i) => (
          <g key={p.part}>
            <path d={`M${p.range[0]} ${p.at[1] - 6}v12M${p.range[1]} ${p.at[1] - 6}v12M${p.range[0]} ${p.at[1]}H${p.range[1]}`} fill="none" stroke="var(--fg-subtle)" strokeWidth="1.75" />
            <text x={names} y={rows[i]} fontSize="21" fontWeight="500" fill="var(--fg-muted)">{p.name}</text>
          </g>
        ))}
        {[[m.backFoot, "var(--fg-subtle)"] as const, [m.frontFoot, "var(--fg)"] as const].map(([foot, ink]) => (
          <line key={ink} x1={foot[0] - 9} y1={m.groundY - 3} x2={foot[0] + 9} y2={m.groundY - 3} stroke={ink} strokeWidth="5" strokeLinecap="round" />
        ))}
        {m.batShape && (
          <g stroke="var(--fg-subtle)" strokeLinecap="round" strokeLinejoin="round">
            <polyline points={pts(m.batShape.handle)} fill="none" strokeWidth="3.5" />
            <polygon points={pts(m.batShape.blade)} fill="var(--bg)" strokeWidth="1.5" />
          </g>
        )}
        {m.arms.map((a) => (
          <g key={a.lead ? "lead" : "rear"}>
            <polyline points={pts(a.points)} fill="none" stroke={a.lead ? "var(--fg)" : "var(--fg-subtle)"} strokeWidth={a.lead ? 2.5 : 2} strokeLinecap="round" strokeLinejoin="round" />
            {a.grip && <circle cx={a.grip[0]} cy={a.grip[1]} r="4.5" fill="var(--fg)" />}
          </g>
        ))}
        {m.ball && <circle cx={m.ball[0]} cy={m.ball[1]} r="4" fill="var(--fg)" />}
        <polyline points={pts([[m.frontFoot[0], m.groundY - 3], ...[...m.parts].reverse().map((p) => p.at)])} fill="none" stroke="var(--brand)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        {m.parts.map((p) =>
          p.state === "in_line" ? <circle key={p.part} cx={p.at[0]} cy={p.at[1]} r="7" fill="var(--brand)" /> : <circle key={p.part} cx={p.at[0]} cy={p.at[1]} r="7" fill="var(--bg)" stroke="var(--warn)" strokeWidth="3" />,
        )}
      </svg>
      <figcaption className="mt-2 text-fg-muted">
        The line at contact, measured on a made-up example. The brackets show where each part should be: here the {m.parts.filter((p) => p.state !== "in_line").map((p) => `${p.name.toLowerCase()} is ${SAID[p.state]}`).join(" and the ") || "whole line is in"}.
      </figcaption>
    </figure>
  );
}
