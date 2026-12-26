// When something stops part-way, the batter is told what happened and what to do, never the
// browser's own error; and a shot's small picture is the one that shows it best.
import { afterEach, describe, expect, it, vi } from "vitest";
import { plainFailure } from "@/components/capture/flow-helpers";
import { bestFrame } from "@/components/sessions/shot-thumb";
import type { AnalysisPayload } from "@/engine/types";

afterEach(() => vi.unstubAllGlobals());

describe("a step that failed", () => {
  const say = (e: unknown, online = true) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("navigator", { onLine: online });
    return plainFailure("Couldn't finish the report", e);
  };
  it("names the cause it can know", () => {
    expect(say(new Error("anything"), false)[0]).toBe("You're offline");
    expect(say(new TypeError("Failed to fetch dynamically imported module"))[0]).toBe("Aline didn't finish loading");
    expect(say(new Event("error"))[0]).toBe("Aline didn't finish loading");
    expect(say(new RangeError("Array buffer allocation failed"))[1]).toMatch(/ran out of memory/);
  });
  it("never shows the browser's own words, and always says what to do", () => {
    for (const e of [new TypeError("t is not an object (evaluating 'n.x')"), new Error("RuntimeError: abort(undefined)"), "a string", null, new RangeError("Out of memory"), new Error("NetworkError")]) {
      const [title, body] = say(e);
      expect(`${title} ${body}`).not.toMatch(/undefined|evaluating|Error|object|abort/);
      expect(body).toMatch(/try again/);
    }
  });
});

describe("a shot's small picture", () => {
  const p = (evidence_frames: number[], contact?: number) => ({ evidence_frames, events: contact === undefined ? [] : [{ type: "contact", frame: contact }] }) as unknown as Pick<AnalysisPayload, "events" | "evidence_frames">;
  it("is contact, else the kept frame nearest it, else the middle one", () => {
    expect(bestFrame(p([10, 40, 62], 40))).toBe(40);
    expect(bestFrame(p([10, 38, 62], 40))).toBe(38);
    expect(bestFrame(p([62, 10, 30]))).toBe(30);
    expect(bestFrame(p([]))).toBeNull();
  });
});
