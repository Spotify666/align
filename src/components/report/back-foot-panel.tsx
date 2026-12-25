// The back-foot defence's base (docs/11-back-foot-defence.md): back foot back and across, front
// foot alongside it, head forward over the back foot, contact under the eyes. Two pictures:
//  - the position at contact (or at the set position when contact wasn't seen): where each part
//    was, against the provisional coaching range;
//  - when the back foot, the front foot and the head set, against contact.

import { Hold } from "@/components/common/hold";
import { positionGraded } from "@/engine/present";
import type { AnalysisPayload, Metric } from "@/engine/types";
import { friendlyRange } from "@/engine/summary";
import { Target } from "../icons";
import { Arrivals, Fact, Placement, secs, TimingUnread } from "./placement";

const ROWS = [
  { id: "bfd_feet_gap", name: "Front foot" },
  { id: "bfd_head", name: "Head" },
  { id: "bfd_hands_eyes", name: "Hands" },
];
const NAMES: Record<string, string> = {
  bfd_back_step: "back foot back",
  bfd_feet_gap: "front foot alongside",
  bfd_head: "head forward",
  bfd_tall: "standing tall",
  bfd_head_height: "standing tall",
  bfd_elbow: "front elbow high",
  bfd_hands_eyes: "contact under the eyes",
  bfd_dead_bat: "soft hands",
  bfd_back_first: "back foot first",
  bfd_set_late: "set before the ball",
};

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;

function where(id: string, v: number, axis: "forward" | "sideways") {
  const near = Math.abs(v) < 0.005;
  if (id === "bfd_feet_gap") return near ? "level with the back foot" : `${pct(v)} of your height ${v > 0 ? "in front of" : "behind"} the back foot`;
  const from = id === "bfd_hands_eyes" ? "head" : "back foot";
  if (near) return id === "bfd_hands_eyes" ? "right under the eyes" : "right over the back foot";
  if (axis === "forward") return `${pct(v)} of your height ${v > 0 ? "in front of" : "behind"} the ${from}`;
  return `${pct(v)} of your height to the ${v > 0 ? "off" : "leg"} side of the ${from}`;
}

/** The base is drawn for a confirmed back-foot defence, or a photo whose position was graded. */
export const hasBackFootBase = (p: AnalysisPayload) => !!p.back_foot && p.requested_shot === "back_foot_defence" && (p.analysis_status === "valid" || positionGraded(p));

/** The base in a few words: right, or what to work on. */
export function backFootTitle(p: AnalysisPayload): string {
  const off = p.metrics.filter((m) => m.inRange === false).map((m) => NAMES[m.id] ?? m.name.toLowerCase());
  return off.length ? `Work on: ${[...new Set(off)].slice(0, 2).join(" and ")}` : "Back, tall and over the ball";
}

/** Where the front foot, head and hands were at contact, and how the batter got there. */
export function BackFootPanel({ payload: p, onSeek }: { payload: AnalysisPayload; onSeek?: (frame: number) => void }) {
  const bf = p.back_foot!;
  const photo = p.mode === "posture_screen";
  const axis = bf.axis;
  const metric = (id: string): (Metric & { value: number }) | undefined => p.metrics.find((m): m is Metric & { value: number } => m.id === id && m.value !== null);
  const seenContact = bf.referenceKind === "contact";
  const moment = photo ? "this photo" : seenContact ? "contact" : "the set position";
  const placed = ROWS.flatMap(({ id, name }) => {
    const m = metric(id);
    return m ? [{ id, name, words: where(id, m.value, axis), value: m.value, range: m.range ? ([m.range.lo, m.range.hi] as const) : null, inRange: m.inRange }] : [];
  });
  const step = metric("bfd_back_step");
  const tall = metric("bfd_tall") ?? metric("bfd_head_height");
  const elbow = metric("bfd_elbow");
  const soft = metric("bfd_dead_bat");
  const first = metric("bfd_back_first");
  const late = metric("bfd_set_late");

  return (
    <div className="space-y-6">
      <p className="text-fg-muted">
        <Hold
          more={
            <>
              <p>
                A back-foot defence is played to a short ball on the stumps: the back foot goes back and across toward the stumps, the front foot follows until it
                is alongside, and you stay tall and side-on with the head forward over the ball. The front elbow stays high and the ball is met under the eyes
                with soft hands, then held.
              </p>
              <p>
                The bars are coaching ranges from published coaching guides: provisional, as nobody has measured this shot in a lab yet. Read{" "}
                {photo ? "on this photo, taken to be the moment of contact" : seenContact ? "at contact" : "at the set position: the bat and ball weren't seen, so contact is placed where your body had set"}.
              </p>
              {axis === "sideways" && (
                <p>
                  Filmed from {p.camera_view === "behind" ? "behind the batter" : "the bowler's end"}, going back runs toward the camera, so how far the back foot went
                  and the gap between the feet can&apos;t be measured. Film side-on to measure the footwork too.
                </p>
              )}
            </>
          }
        >
          Where each part was at {moment}
        </Hold>
      </p>

      {placed.length > 0 && (
        <Placement label={`Where your front foot, head and hands were at ${moment}`} rows={placed} from={-0.2} to={0.35} ends={axis === "forward" ? ["toward the stumps", "toward the bowler"] : ["leg side", "off side"]} />
      )}

      <dl className="divide-y divide-line border-y border-line empty:hidden">
        {step && <Fact name="Back foot back" inRange={step.inRange}>{pct(step.value)} of your height{step.range ? ` (aim for ${friendlyRange(step)})` : ""}</Fact>}
        {tall && (
          <Fact name="Standing tall" inRange={tall.inRange}>
            {tall.id === "bfd_tall" ? (tall.value > 0.005 ? `head ${pct(tall.value)} of your height lower than in the stance` : "head as high as in the stance") : `head at ${pct(tall.value)} of your height`}
          </Fact>
        )}
        {elbow && (
          <Fact name="Front elbow" inRange={elbow.inRange}>
            {pct(elbow.value)} of your height {elbow.value >= -0.005 ? "above" : "below"} the shoulder
          </Fact>
        )}
        {soft && <Fact name="Soft hands" inRange={soft.inRange}>hands moved {pct(soft.value)} of your height after the ball</Fact>}
        {first && <Fact name="Back foot first" inRange={first.inRange}>{first.value >= 0 ? `${secs(first.value)} before the front foot` : `no, the front foot set ${secs(first.value)} sooner`}</Fact>}
        {late && <Fact name="Set before the ball" inRange={late.inRange}>{late.value <= 0 ? "yes" : `no, still moving for ${secs(late.value)}`}</Fact>}
      </dl>

      {onSeek && !photo && (
        <button type="button" className="btn btn-ghost" onClick={() => onSeek(bf.referenceFrame)}>
          <Target size={16} /> See this moment
        </button>
      )}
    </div>
  );
}

/** When the back foot, the front foot and the head set. */
export function BackFootTiming({ payload: p }: { payload: AnalysisPayload }) {
  const { arrivals: a, axis, referenceKind } = p.back_foot!;
  if (!a) return <TimingUnread />;
  const still = (id: "back_foot" | "front_foot" | "head") => (a[id].still ? (id !== "head" && axis === "sideways" ? "it moves toward the camera, so it can't be timed" : "hardly moved") : "not seen");
  return (
    <Arrivals
      label="When your back foot, front foot and head set"
      moment={referenceKind === "contact" ? "contact" : "set"}
      rows={[
        { id: "back_foot", name: "Back foot set", ms: a.back_foot.ms, why: still("back_foot") },
        { id: "front_foot", name: "Front foot alongside", ms: a.front_foot.ms, why: still("front_foot") },
        { id: "head", name: "Head settled", ms: a.head.ms, why: still("head") },
      ]}
    />
  );
}
