import type { AnalysisPayload, AnalysisStatus } from "@/engine/types";
import { CameraOff, Check, Question, Swap } from "../icons";

/** Each kind of result: its words, its colour and its icon. The words always come with the colour. */
export const STATUS_META: Record<AnalysisStatus | "posture_screen", { label: string; short: string; tone: string; ring: string; Icon: typeof Check }> = {
  valid: { label: "Front-foot defence", short: "Confirmed", tone: "text-ok", ring: "border-ok/50", Icon: Check },
  invalid_for_requested_analysis: { label: "Another shot", short: "Another shot", tone: "text-warn", ring: "border-warn/50", Icon: Swap },
  uncertain_shot: { label: "Not confirmed", short: "Not confirmed", tone: "text-warn", ring: "border-warn/50", Icon: Question },
  capture_failed: { label: "Couldn't be read", short: "Couldn't be read", tone: "text-neutral", ring: "border-neutral/50", Icon: CameraOff },
  posture_screen: { label: "Photo check", short: "Photo", tone: "text-neutral", ring: "border-neutral/50", Icon: Check },
};

export const statusKey = (p: Pick<AnalysisPayload, "analysis_status" | "mode">) =>
  p.mode === "posture_screen" && p.analysis_status !== "capture_failed" ? "posture_screen" : p.analysis_status;

/** The result in a few words, naming the shot that was confirmed. */
export const statusLabel = (p: Pick<AnalysisPayload, "analysis_status" | "mode" | "requested_shot">) =>
  statusKey(p) === "valid" && p.requested_shot === "back_foot_defence" ? "Back-foot defence" : STATUS_META[statusKey(p)].label;

export function StatusPill({ payload }: { payload: Pick<AnalysisPayload, "analysis_status" | "mode"> }) {
  const m = STATUS_META[statusKey(payload)];
  return (
    <span className={`chip ${m.ring} ${m.tone}`}>
      <m.Icon size={14} /> {m.short}
    </span>
  );
}
