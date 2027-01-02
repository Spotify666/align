// Typed contracts for the analysis engine.
// Raw observations (input), derived evidence and the immutable analysis payload
// are separate types so they can be stored separately and versioned.

export const JOINTS = [
  "nose",
  "left_shoulder",
  "right_shoulder",
  "left_elbow",
  "right_elbow",
  "left_wrist",
  "right_wrist",
  "left_hip",
  "right_hip",
  "left_knee",
  "right_knee",
  "left_ankle",
  "right_ankle",
  "left_heel",
  "right_heel",
  "left_foot",
  "right_foot",
] as const;
export type Joint = (typeof JOINTS)[number];
export const J: Record<Joint, number> = Object.fromEntries(JOINTS.map((j, i) => [j, i])) as Record<Joint, number>;

export type Handedness = "right" | "left";
export type Tier = "quick" | "session3d" | "lab";
export type TrackSource = "fixture" | "model" | "user_marked" | "interpolated" | "none";

export const SHOT_CLASSES = [
  "front_foot_defence",
  "front_foot_drive",
  "back_foot_defence",
  "pull",
  "hook",
  "cut",
  "sweep",
  "leave",
  "unknown",
] as const;
export type ShotClass = (typeof SHOT_CLASSES)[number];

export type AnalysisStatus = "valid" | "invalid_for_requested_analysis" | "uncertain_shot" | "capture_failed";

/** The shots Aline analyses. Every observation is analysed as one of them (default: the front-foot defence). */
export const TARGET_SHOTS = ["front_foot_defence", "back_foot_defence"] as const;
export type TargetShot = (typeof TARGET_SHOTS)[number];

/** Normalised image point: x in [0,1] of width, y in [0,1] of height (y down), c = confidence. */
export type ImgPoint = readonly [number, number, number] | null;
/** Batter-centric 3D point in metres: forward (toward bowler), up, lateral (toward off side), confidence. */
export type WorldPoint = readonly [number, number, number, number] | null;
/**
 * Monocular 3D pose ESTIMATE in camera axes (metres, origin at the hip centre):
 * x to image right, y down, z away from the camera, plus confidence. MediaPipe
 * "world landmarks" have this shape. Used only to recover the forward axis when
 * the camera looks along the pitch (front-on or behind the batter).
 */
export type CameraPoint = readonly [number, number, number, number] | null;

/** Where the phone was: side-on (square of the pitch), front-on (bowler's end) or behind the batter. */
export type CameraView = "side_on" | "front_on" | "behind" | "oblique" | "unknown";

/** Moment a photo shows, when the athlete tags it. */
export type PhotoPhase = "stance" | "stride" | "contact" | "finish";

export interface FrameQuality {
  frame: number;
  /** Mean luma 0..1 */
  brightness: number;
  /** Luma standard deviation 0..1 */
  contrast: number;
  /** Normalised Laplacian variance; higher is sharper */
  sharpness: number;
  /** Mean absolute background change vs previous sample 0..1 (camera shake proxy) */
  backgroundMotion: number;
}

export interface CaptureObservation {
  schema: "align.observation/1";
  id: string;
  source: "fixture" | "browser_capture";
  /** Fixtures and synthetic data must be shown as DEMO DATA everywhere. */
  demo: boolean;
  label?: string;
  media: {
    kind: "video" | "photo";
    width: number;
    height: number;
    /** Frames per second of the analysed samples; null for a photo. */
    fps: number | null;
    fpsSource: "container" | "playback" | "fixture" | "unknown";
    durationMs: number;
    frameCount: number;
    /** Source time (ms) of the first analysed frame, when the analysis covers part of a longer clip. */
    sourceStartMs?: number;
    /** The camera cut or zoomed away from the batter: only this stretch of the clip shows the stroke. */
    trimmed?: boolean;
    /** With `trimmed`: nothing in the picture changed there, Aline lost sight of the batter. */
    lost?: boolean;
  };
  tier: Tier;
  athlete: {
    handedness: Handedness;
    heightCm: number | null;
  };
  camera: {
    view: CameraView;
    /** Which image edge the bowler is on, so "forward" is semantic, not a screen direction. */
    bowlerSide: "left" | "right";
    /**
     * How the camera moved since the first frame, per frame (normalised image units; + = the
     * picture moved right / down), measured on the background; null where it couldn't be read.
     * Absent on observations made before it was measured: the camera's movement is then unknown.
     */
    shift?: Array<readonly [number, number] | null>;
  };
  calibration: {
    source: "fixture" | "user_marked" | "none";
    /** Metres per normalised image-height unit at the batter's depth. */
    metresPerUnit: number | null;
    /** Image x of the batter's stumps base (normalised). */
    stumpsX: number | null;
    /** Image y of the ground at the batter (normalised). */
    groundY: number | null;
  };
  quality: {
    frames: FrameQuality[];
    /** Largest number of people detected in any frame. */
    maxPeople: number;
  };
  /** Timestamp (ms) for each analysed frame. */
  t: number[];
  /** body[frame][jointIndex] in JOINTS order. */
  body: ImgPoint[][];
  /** Optional triangulated body for the 3D tier, body3d[frame][jointIndex]. */
  body3d?: WorldPoint[][];
  /**
   * Monocular depth ESTIMATE (lateral metres per frame per joint) for the 3D viewer only.
   * Never read by the engine; drawn as "estimated" so it is not mistaken for a measurement.
   */
  vizDepth?: number[][];
  /** Monocular 3D pose estimate per frame (see CameraPoint). Read only for front-on / behind views. */
  poseWorld?: CameraPoint[][];
  /** Photo sets: each frame is a separate photo, optionally tagged with the moment it shows. */
  photoPhases?: Array<PhotoPhase | null>;
  bat: { source: TrackSource; handle: ImgPoint[]; toe: ImgPoint[] };
  ball: { source: TrackSource; points: ImgPoint[] };
  /** Event marks supplied by the athlete or coach (frame indices). */
  marks: { bounceFrame: number | null; contactFrame: number | null };
  /** The shot to analyse it as. Absent: the front-foot defence (every observation before the back-foot defence). */
  target?: TargetShot;
}

// ----- Derived evidence -----

export type CheckStatus = "pass" | "warn" | "fail" | "not_applicable";

export interface QualityCheck {
  id: string;
  label: string;
  status: CheckStatus;
  value: string;
  requirement: string;
  /** Concrete correction for the next recording, when not passing. */
  correction?: string;
}

export interface CaptureQuality {
  status: "pass" | "warn" | "fail";
  confidence: number;
  checks: QualityCheck[];
}

export interface TrackingSummary {
  body: { coverage: number; meanConfidence: number; ok: boolean };
  bat: { coverage: number; source: TrackSource; ok: boolean };
  ball: { coverage: number; source: TrackSource; ok: boolean };
  pitch: { calibrated: boolean; source: CaptureObservation["calibration"]["source"]; scaleUnit: "m" | "stature" };
  depth: { available: boolean };
}

export type EventType =
  | "setup"
  | "trigger"
  | "bounce"
  | "front_foot_plant"
  | "back_foot_commit"
  | "backswing_top"
  | "downswing_onset"
  | "contact"
  | "follow_through"
  | "recovery";

export interface MotionEvent {
  id: string;
  type: EventType;
  frame: number;
  tMs: number;
  confidence: number;
  method: string;
}

export interface DeliveryContext {
  available: boolean;
  reason?: string;
  bounceDistanceM: number | null;
  bounceUncertaintyM: number | null;
  heightAtBatterM: number | null;
  /** Height at batter divided by stature, comparable without scale. */
  heightAtBatterRel: number | null;
  length: { full: number; good: number; short: number } | null;
  lengthLabel: "full" | "good" | "short" | "uncertain" | null;
  confidence: number;
  evidenceIds: string[];
}

export interface ShotFeature {
  id: string;
  label: string;
  value: number | null;
  unit: string;
  /** Plain-language reading of the value, e.g. "horizontal bat at contact". */
  reading: string;
  evidenceIds: string[];
  modality: "body" | "bat" | "ball" | "body+bat" | "body+ball" | "bat+ball";
}

export interface RangeRef {
  lo: number;
  hi: number;
  kind: "provisional_coaching" | "personal_baseline";
  cohort: string;
  source: string;
}

export type MetricDomain = "alignment" | "setup" | "footwork" | "head_trunk" | "sequence" | "bat_contact" | "outcome";

export interface Metric {
  id: string;
  name: string;
  domain: MetricDomain;
  status: "measured" | "estimated" | "not_measured";
  value: number | null;
  uncertainty: number | null;
  unit: string;
  decimals: number;
  confidence: number;
  phase: string;
  meaning: string;
  relevance: string;
  range: RangeRef | null;
  inRange: boolean | null;
  evidenceIds: string[];
  limitation?: string;
  /** Why it was not measured. */
  reason?: string;
  /** The line metrics: read along the pitch ("forward", side-on) or across it ("sideways", from either end). */
  axis?: "forward" | "sideways";
}

export interface DomainResult {
  domain: MetricDomain;
  label: string;
  status: "within_range" | "review" | "not_measured";
  metricIds: string[];
  summary: string;
}

export interface Finding {
  metricId: string;
  title: string;
  observation: string;
  evidenceIds: string[];
}

export interface Drill {
  id: string;
  name: string;
  constraint: string;
  dosage: string;
  passCondition: string;
  cue: string;
  /** Step on the way to match speed: 1 shadow, 2 static or dropped ball, 3 throw-downs, 4 machine or live bowling. */
  level?: 1 | 2 | 3 | 4;
}

export interface PlanItem {
  priority: Finding;
  consequence: string;
  cue: string;
  drills: Drill[];
  retest: string;
  /** The whole progression for this fault, easiest first; `startLevel` is where this result starts it. */
  ladder?: Drill[];
  startLevel?: 1 | 2 | 3 | 4;
  /** The measurable target that closes the fault, in the metric's own terms. */
  target?: string;
}

export type LinePartId = "head" | "shoulder" | "knee";
export interface LineSummary {
  axis: "forward" | "sideways";
  referenceFrame: number;
  referenceKind: "contact" | "set";
  atReference: Record<LinePartId, number | null>;
  bands: Record<LinePartId, [number, number]>;
  sideUnclear: boolean;
  held: number | null;
  arrivals: Record<"foot" | "knee" | "shoulder" | "head", { frame: number | null; ms: number | null; still: boolean }> | null;
  spreadMs: number | null;
  latestMs: number | null;
  /** Per-frame offsets from `from` to `to` (null where unseen). */
  trace: { from: number; to: number; head: (number | null)[]; shoulder: (number | null)[]; knee: (number | null)[] };
}

export type BackFootPartId = "head" | "front_shoulder" | "hands" | "front_ankle";
export interface BackFootSummary {
  axis: "forward" | "sideways";
  referenceFrame: number;
  referenceKind: "contact" | "set";
  /** Where each part is relative to the back ankle (× stature). */
  atReference: Record<BackFootPartId, number | null>;
  /** How far the back foot travelled back toward the stumps (side-on only). */
  backStep: number | null;
  /** Head drop from the stance (× stature; + = lower). */
  headDrop: number | null;
  /** When the back foot, the front foot and the head set, relative to the reference (ms). */
  arrivals: Record<"back_foot" | "front_foot" | "head", { frame: number | null; ms: number | null; still: boolean }> | null;
  /** Per-frame offsets from `from` to `to` (null where unseen), for the report's chart. */
  trace: { from: number; to: number; head: (number | null)[]; front_ankle: (number | null)[] };
}

export interface Limitation {
  id: string;
  text: string;
}

export interface AnalysisPayload {
  schema: "align.analysis/1";
  analysis_id: string;
  created_at: string;
  demo: boolean;
  label?: string;
  mode: "video" | "posture_screen";
  tier: Tier;
  analysis_status: AnalysisStatus;
  status_reason: string;
  /**
   * What confirmed a valid shot: "full" = body, bat and ball; "body" = body and hand
   * movement only (bat and/or ball not seen; their measures are not reported).
   */
  evidence_basis?: "full" | "body";
  headline: string;
  requested_shot: TargetShot;
  observed_shot: {
    label: ShotClass;
    display: string;
    probability: number;
    evidence_ids: string[];
  } | null;
  shot_probabilities: Record<ShotClass, number> | null;
  classifier: { version: string; calibrated: false; evidenceCoverage: number } | null;
  capture_confidence: number;
  capture: CaptureQuality;
  tracking: TrackingSummary;
  handedness: Handedness;
  delivery: DeliveryContext;
  events: MotionEvent[];
  features: ShotFeature[];
  metrics: Metric[];
  domains: DomainResult[];
  technique_index: { value: number; band: [number, number]; inputs: string[]; weightsVersion: string } | null;
  strengths: Finding[];
  priorities: Finding[];
  drill_candidates: Drill[];
  plan: PlanItem | null;
  limitations: Limitation[];
  recapture: string[];
  evidence_frames: number[];
  /** Camera position the analysis assumed (absent on payloads made before views were supported). */
  camera_view?: CameraView;
  /**
   * Ungraded movement observations for an uncertain shot: no ranges, no score.
   * Shown so the athlete still learns something, without implying a defence verdict.
   */
  observations?: Metric[];
  /**
   * The line (head, front shoulder, front knee over the front foot) and how it formed: read
   * at `referenceFrame` (contact, or the set position when contact wasn't seen). Offsets are
   * × stature from the front ankle along `axis`. For the report's line view and comparisons.
   */
  line?: LineSummary;
  /**
   * The back-foot defence's position and how it formed (back-foot analyses only): offsets ×
   * stature from the back ankle along `axis`, read at `referenceFrame`. For the report's view.
   */
  back_foot?: BackFootSummary;
  /**
   * The back-foot defence's definition checked on the body (back-foot analyses of a video):
   * no stride, went back, stayed tall, a defensive bat. pass null = not seen from this camera.
   */
  back_foot_checks?: Array<{ id: "no_stride" | "went_back" | "stayed_tall" | "dead_bat"; pass: boolean | null; value: number | null; limit: string; reading: string }>;
  /** Photos: how the position measures up to the shot's position formula (frame = the photo it was read from). */
  position_check?: {
    met: number;
    checked: number;
    verdict: "matches" | "mostly" | "partly" | "doesnt_match" | "not_on_front_foot" | "not_on_back_foot" | "not_enough" | "not_side_on";
    frame: number;
    /** Photo at an angle: only the checks that survive the angle were made. */
    angled?: boolean;
  };
  /** Photo sets: per-photo posture observations, in the order the photos were given. */
  photo_set?: Array<{ frame: number; phase: PhotoPhase | null; observations: Metric[]; note?: string }>;
  versions: {
    engine: string;
    metric_version: string;
    classifier: string;
    registry_hash: string;
    pose_model: string;
    bat_source: TrackSource;
    ball_source: TrackSource;
  };
  input_hash: string;
  result_hash: string;
}
