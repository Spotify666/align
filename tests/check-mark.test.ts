// A tap that marks the ball or the bat is held to what a bat can reach and to the order things happen in. Tried on the
// generator's own ball and bat, which know where they were: a true tap is never refused, whatever the shot, side or view.
import { describe, expect, it } from "vitest";
import { evalCases } from "@/engine/eval/suite";
import { J, type CaptureObservation } from "@/engine/types";
import { heightInPicture, wrongTap } from "@/lib/capture/check-mark";

const tracked = (o: CaptureObservation) => ({ body: o.body, width: o.media.width, height: o.media.height });
const none = { bounce: null, contact: null };

describe("a tap on the ball or the bat", () => {
  it("is never refused where the bat and ball really are", () => {
    let taps = 0;
    const refused: string[] = [];
    for (const c of evalCases()) {
      const o = c.obs;
      const tr = tracked(o);
      const say = (what: string, no: string | null) => void (taps++, no && refused.push(`${c.id} ${what}: ${no}`));
      for (let f = 0; f < o.body.length; f += 5) {
        const [h, t] = [o.bat.handle[f], o.bat.toe[f]];
        if (!h || !t) continue;
        say(`handle ${f}`, wrongTap(tr, none, { what: "handle", frame: f, at: [h[0], h[1]] }));
        // A bat pointing at the camera looks like a point: that one picture is asked for again.
        const seen = Math.hypot((t[0] - h[0]) * (tr.width / tr.height), t[1] - h[1]) / heightInPicture(tr)!;
        if (seen > 0.05) say(`toe ${f}`, wrongTap(tr, none, { what: "toe", frame: f, at: [t[0], t[1]], handle: [h[0], h[1]] }));
        // Anywhere on the blade is where the ball may meet it.
        say(`ball ${f}`, wrongTap(tr, none, { what: "contact", frame: f, at: [t[0], t[1]] }));
      }
    }
    expect(taps).toBeGreaterThan(500);
    expect(refused).toEqual([]);
  });

  const o = evalCases().find((c) => c.obs.camera.view === "side_on")!.obs;
  const tr = tracked(o);
  const f = Math.round(o.body.length / 2);
  const w = o.body[f]![J.left_wrist]!;
  const tall = heightInPicture(tr)! / (tr.width / tr.height);

  it("is asked for again where no bat reaches", () => {
    expect(wrongTap(tr, none, { what: "contact", frame: f, at: [w[0] + tall, w[1]] })).toMatch(/can't reach/);
    expect(wrongTap(tr, none, { what: "handle", frame: f, at: [w[0] + 0.5 * tall, w[1]] })).toMatch(/away from the hands/);
    expect(wrongTap(tr, none, { what: "toe", frame: f, at: [w[0] + tall, w[1]], handle: [w[0], w[1]] })).toMatch(/longer than a bat/);
    expect(wrongTap(tr, none, { what: "toe", frame: f, at: [w[0], w[1]], handle: [w[0], w[1]] })).toMatch(/still the handle/);
  });

  it("is asked for again in the wrong order", () => {
    const at: [number, number] = [w[0], w[1]];
    expect(wrongTap(tr, { bounce: { frame: f, at }, contact: null }, { what: "contact", frame: f, at })).toMatch(/before the bounce/);
    expect(wrongTap(tr, { bounce: null, contact: { frame: f, at } }, { what: "after", frame: f, at })).toMatch(/before the ball met/);
    expect(wrongTap(tr, { bounce: { frame: f - 5, at }, contact: null }, { what: "contact", frame: f, at })).toBeNull();
  });

  it("is taken where the hands weren't seen: nothing to hold it to", () => {
    const blind = { ...tr, body: tr.body.map((fr) => fr.map((p, i) => (i === J.left_wrist || i === J.right_wrist ? null : p))) };
    expect(wrongTap(blind, none, { what: "contact", frame: f, at: [w[0] + tall, w[1]] })).toBeNull();
  });
});
