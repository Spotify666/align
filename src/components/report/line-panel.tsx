// The line: head, front shoulder and front knee over the front foot, held until the bat meets
// the ball, with the foot, knee and shoulder arriving together. Two pictures:
//  - the stack at contact (or at the set position when contact wasn't seen): how far each part
//    was from the front ankle, against the range professionals play in;
//  - when each part arrived in its set position, against contact.

import { Hold } from "@/components/common/hold";
import type { AnalysisPayload, LinePartId } from "@/engine/types";
import { Target } from "../icons";
import { Arrivals, Fact, Placement, secs, TimingUnread } from "./placement";

const PARTS: Array<{ id: LinePartId; name: string }> = [
  { id: "head", name: "Head" },
  { id: "shoulder", name: "Front shoulder" },
  { id: "knee", name: "Front knee" },
];

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;

function where(v: number, axis: "forward" | "sideways") {
  if (Math.abs(v) < 0.005) return "over the front foot";
  if (axis === "forward") return `${pct(v)} of your height ${v > 0 ? "ahead" : "behind"}`;
  return `${pct(v)} of your height to the ${v > 0 ? "off" : "leg"} side`;
}

const inBand = (p: AnalysisPayload, id: LinePartId): boolean | null => {
  const line = p.line!;
  const v = line.atReference[id];
  if (v === null || (id === "head" && line.sideUnclear)) return null;
  return v >= line.bands[id][0] && v <= line.bands[id][1];
};

/** The line in a few words: in line, or which part was out of it. */
export function lineTitle(p: AnalysisPayload): string {
  const read = PARTS.map((x) => ({ ...x, ok: inBand(p, x.id) })).filter((x) => x.ok !== null);
  const off = read.filter((x) => !x.ok);
  if (off.length) return `Out of line: ${off.map((x) => x.name.toLowerCase()).join(" and ")}`;
  return read.length ? `In line at ${p.line!.referenceKind === "contact" ? "contact" : "the set position"}` : "Head, shoulder and knee over the front foot";
}

/** Where the head, front shoulder and front knee were over the front foot, and how the line was held. */
export function LinePanel({ payload: p, onSeek }: { payload: AnalysisPayload; onSeek?: (frame: number) => void }) {
  const line = p.line!;
  const axis = line.axis;
  const metric = (id: string) => p.metrics.find((m) => m.id === id);
  const seenContact = line.referenceKind === "contact";
  const moment = seenContact ? "contact" : "the set position";
  const held = metric("line_held");
  const sync = metric("sync_spread");
  const late = metric("set_late");
  const placed = PARTS.flatMap((part) => {
    const v = line.atReference[part.id];
    return v === null ? [] : [{ id: part.id, name: part.name, words: where(v, axis), value: v, range: line.bands[part.id] as readonly [number, number], inRange: inBand(p, part.id) }];
  });

  return (
    <div className="space-y-6">
      <p className="text-fg-muted">
        <Hold
          more={
            <>
              <p>
                A front-foot defence is built on one line: the front shoulder leads into the line of the ball, the head goes over the ball, and the front knee
                and foot stay under them, held until the bat meets the ball. The stride changes with the length of the ball; this line doesn&apos;t.
              </p>
              <p>
                The bars show where professionals&apos; head, shoulder and knee sit ({axis === "sideways" ? "323 international defences" : "coaching geometry, checked on side-on photos"}).
                Read {seenContact ? "at contact" : "at the set position: the bat and ball weren't seen, so contact is placed where your body had set"}.
              </p>
              {axis === "sideways" && (
                <p>
                  Filmed from {p.camera_view === "behind" ? "behind the batter" : "the bowler's end"}, the camera sees the line sideways. How far forward your head
                  and shoulder are needs a side-on video, or two phones.
                </p>
              )}
            </>
          }
        >
          How far each was from your front foot at {moment}
        </Hold>
      </p>

      <Placement
        label={`Your head, front shoulder and front knee at ${moment}, from your front foot`}
        rows={placed}
        from={-0.25}
        to={0.3}
        ends={axis === "forward" ? ["behind the front foot", "ahead"] : ["leg side", "off side"]}
      />

      {(held?.value != null || sync?.value != null || late?.value != null) && (
        <dl className="divide-y divide-line border-y border-line">
          {held?.value != null && <Fact name="Held to the ball" inRange={held.inRange}>{Math.round(held.value * 100)}% of the time from your foot landing</Fact>}
          {sync?.value != null && <Fact name="Foot, knee and shoulder" inRange={sync.inRange}>within {secs(sync.value)} of each other (aim for 0.15 s or less)</Fact>}
          {late?.value != null && <Fact name="Set before the ball" inRange={late.inRange}>{late.value <= 0 ? "yes" : `no, still moving for ${secs(late.value)}`}</Fact>}
        </dl>
      )}

      {onSeek && (
        <button type="button" className="btn btn-ghost" onClick={() => onSeek(line.referenceFrame)}>
          <Target size={16} /> See this moment
        </button>
      )}
    </div>
  );
}

/** When the front foot landed, the knee took the weight, and the front shoulder and head arrived. */
export function LineTiming({ payload: p }: { payload: AnalysisPayload }) {
  const { arrivals: a, axis, referenceKind } = p.line!;
  if (!a) return <TimingUnread />;
  const still = (id: "foot" | "knee" | "shoulder" | "head") => (a[id].still ? (id === "foot" && axis === "sideways" ? "it moves toward the camera, so it can't be timed" : "hardly moved") : "not seen");
  return (
    <Arrivals
      label="When your front foot, knee, shoulder and head arrived"
      moment={referenceKind === "contact" ? "contact" : "set"}
      rows={[
        { id: "foot", name: "Front foot landed", ms: a.foot.ms, why: still("foot") },
        { id: "knee", name: "Knee took the weight", ms: a.knee.ms, why: still("knee") },
        { id: "shoulder", name: "Front shoulder arrived", ms: a.shoulder.ms, why: still("shoulder") },
        { id: "head", name: "Head arrived", ms: a.head.ms, why: still("head") },
      ]}
    />
  );
}
