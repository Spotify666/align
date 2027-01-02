// Every threshold, range, weight and model version the engine uses lives here.
// Values are PROVISIONAL: authored for a prototype and not yet fitted to labelled
// cricket data. The registry hash is written into every analysis payload so a
// report can always be traced to the exact rule set that produced it.

import { canonicalJson, sha256 } from "./math";
import { FRONTAL_METRICS } from "./frontal";
import { LINE_BANDS, LINE_SOURCE } from "./alignment";
import { BFD_METRICS, BFD_METRIC_VERSION } from "./backfoot-defs";

export const ENGINE_VERSION = "0.9.9";
export const METRIC_VERSION = "ffd-0.6.0";
export const CLASSIFIER_VERSION = "prototype-bands-0.5.0";
export const POSE_MODEL = "mediapipe-pose_landmarker_full-float16-v1";

export interface Threshold {
  value: number;
  unit: string;
  rationale: string;
}

export const THRESHOLDS = {
  // Capture quality gate
  // Size is judged on the batter, not the frame: a small photo filled by the batter can be
  // sharper than a 4K frame where the batter is a speck.
  "capture.min_batter_px": { value: 250, unit: "px standing height", rationale: "Below this a thigh spans under ~60 px, so a 2 px landmark error moves a joint angle by about 3°." },
  "capture.fail_batter_px": { value: 100, unit: "px standing height", rationale: "Below this a thigh spans about 25 px: joint angles are uncertain by 6° or more, too coarse to grade." },
  "capture.min_fps_timing": { value: 60, unit: "fps", rationale: "At 60 fps one frame is ~17 ms; below that contact and timing windows are coarser than the movements they describe." },
  "capture.min_fps_any": { value: 15, unit: "fps", rationale: "Below 15 fps a defence spans too few frames to find the stroke. Real defences re-tracked at 15 and 10 fps kept the same verdict; timing is reported with one frame of uncertainty." },
  "capture.min_duration_ms": { value: 1200, unit: "ms", rationale: "Needs setup, delivery and follow-through in one clip." },
  "capture.min_body_coverage": { value: 0.85, unit: "fraction", rationale: "Batter must be visible in most frames." },
  "capture.fail_body_coverage": { value: 0.5, unit: "fraction", rationale: "Batter missing from half the clip." },
  "capture.min_brightness": { value: 0.18, unit: "luma", rationale: "Dark footage raises pose noise." },
  "capture.max_brightness": { value: 0.9, unit: "luma", rationale: "Blown highlights hide the ball and bat edges." },
  "capture.min_contrast": { value: 0.08, unit: "luma sd", rationale: "Flat images hide limb edges." },
  "capture.min_sharpness": { value: 0.012, unit: "laplacian var", rationale: "Motion blur prevents bat and ball tracking." },
  "capture.max_background_motion": { value: 0.06, unit: "fraction", rationale: "Hand-held shake corrupts displacement measures." },

  // Tracking
  "tracking.joint_min_conf": { value: 0.5, unit: "confidence", rationale: "Landmarks below this are treated as unobserved." },
  "tracking.bat_min_coverage": { value: 0.5, unit: "fraction", rationale: "Bat path needs most of the swing." },
  "tracking.ball_min_points": { value: 4, unit: "frames", rationale: "Fewer points cannot fix a trajectory." },

  // Delivery context (pace-oriented; spin needs separate bands)
  "delivery.full_good_boundary_m": { value: 5.5, unit: "m from batter's stumps", rationale: "Provisional pace boundary; refit per bowler type." },
  "delivery.good_short_boundary_m": { value: 8.0, unit: "m from batter's stumps", rationale: "Provisional pace boundary; refit per bowler type." },
  "delivery.boundary_softness_m": { value: 0.9, unit: "m", rationale: "Soft membership avoids hard cliffs at a boundary." },
  "delivery.short_height_rel": { value: 0.62, unit: "stature", rationale: "Ball arriving above ~waist-to-chest height suggests short length." },

  // Classification and acceptance
  "classifier.unknown_log_likelihood": { value: -5.5, unit: "log-lik", rationale: "If no prototype fits better than this, the clip is out of distribution." },
  "classifier.temperature": { value: 1.4, unit: "", rationale: "Softens prototype scores; NOT an empirical calibration." },
  "ffd.accept.min_probability": { value: 0.8, unit: "probability", rationale: "Acceptance is deliberately strict; false acceptance is release-blocking." },
  "ffd.accept.min_margin": { value: 0.3, unit: "probability", rationale: "Top class must clearly beat the runner-up." },
  "ffd.accept.max_unknown": { value: 0.1, unit: "probability", rationale: "Out-of-distribution mass must be small." },
  "ffd.accept.min_evidence_coverage": { value: 0.75, unit: "fraction", rationale: "Most discriminative features must be observed." },
  "stroke.min_hand_speed": { value: 0.6, unit: "× stature/s", rationale: "Below this peak hand speed, and without a front-foot stride, no batting stroke was played (a still pose, someone standing in shot)." },
  "stroke.min_hands_down": { value: 0.25, unit: "× stature/s", rationale: "Without the bat and ball, a defence is not confirmed when the hands were seen and neither came down: they come down to meet the ball. In every real or filmed defence confirmed so far a hand came down, against the hips, at 0.38 and more (over a tenth of a second); a coach stepping back and across while talking, the bat held still, read 0.15 and had been confirmed as a back-foot defence (2027-01-02)." },
  "ffd.min_head_drop": { value: 0.05, unit: "× stature", rationale: "A front-foot defence goes forward and down into the ball: the head drops, or the hips do as the front knee bends (either is enough: a beginner may stay upright or keep the leg straight). Real defences lowered the head 0.17–0.39 × height; a stance and backlift with no stroke, 0.03." },
  "ffd.min_hip_drop": { value: 0.03, unit: "× stature", rationale: "Hips: real defences 0.10–0.23 × height; a stance and backlift 0.02; back-foot shots about 0." },
  "stroke.max_zoom_for_rejection": { value: 1.8, unit: "× size change", rationale: "Broadcast clips that zoomed 2.3–2.4× during the stroke were classified correctly only 2 times in 3 (a defence read as a drive). Past this zoom no different shot is named; the result is uncertain instead." },
  "stroke.min_seen_after_s": { value: 0.5, unit: "s", rationale: "How long the recording must go on after a guessed contact before a drive, or a shot without a name, is said to be another shot. Cut off around contact, generated defences called another shot had under 0.5 s left in 100 of 101 cases; whole recordings of other shots always had 0.9 s or more, and filmed ones 0.6 s. A match defence lost sight of as the ball arrived was called a back-foot shot, and a filmed one a drive (2027-01-02)." },
  // Foot-movement markers (events.ts). The first five were inline numbers in the detector until
  // engine 0.9.0; their values are unchanged. The last is new with the steady markers.
  "events.foot.move_speed": { value: 0.35, unit: "× stature/s", rationale: "A foot moving this fast along the pitch is stepping, not shifting weight: a 0.6 m stride in 0.3 s is about 1.1 × stature/s; a shuffle in the stance stays under 0.1." },
  "events.foot.still_speed": { value: 0.12, unit: "× stature/s", rationale: "Below this the front foot has landed: about a third of the stepping speed, and above what tracker jitter alone reads on a planted foot." },
  "events.foot.min_stride": { value: 0.08, unit: "× stature", rationale: "The front ankle must travel at least this far forward of the stance for a landing to be looked for (14 cm for a 1.75 m batter)." },
  "events.foot.settled_forward": { value: 0.06, unit: "× stature", rationale: "A landing is only placed once the foot is at least this far forward of the stance, so a pause mid-shuffle isn't taken for it." },
  "events.foot.min_back": { value: 0.06, unit: "× stature", rationale: "The back ankle must travel at least this far toward the stumps for a back-foot movement to be marked." },
  "events.foot.sustain_s": { value: 0.08, unit: "s", rationale: "A step is marked where the foot keeps moving for this long, not where one frame reads fast: over 80 ms, tracker jitter of 0.5% of height averages to about 0.09 × stature/s, a quarter of the stepping speed, at any frame rate. Generated movement with tracker-like noise, 30–240 fps: the first-movement marker's 90th-percentile error fell from 409 to 67 ms against the old single-frame rule (scripts/eval/foot-markers.probe.ts). Not yet checked on labelled real clips." },
  // Bat and contact markers (events.ts): inline numbers in the detector until engine 0.9.0, values unchanged.
  "events.contact.max_bat_ball_gap": { value: 0.08, unit: "× stature", rationale: "Contact is read from the ball passing within this of the bat (14 cm for a 1.75 m batter: a bat's width plus the tracker's error on a blurred ball). Further apart, the ball missed the bat or one of them was mistracked." },
  "events.contact.min_drop": { value: 0.05, unit: "× stature", rationale: "Without bat and ball, contact is looked for only where the head, or the hands, came down by at least this much (9 cm): smaller falls are shuffles in the stance, not the body going into the ball." },
  "events.bat.downswing_speed": { value: 0.6, unit: "× stature/s", rationale: "The downswing starts where the bat toe (or the hands) first falls this fast: about 1 m/s, well above the drift of a held backlift." },
  "events.bat.settled_speed": { value: 0.3, unit: "× stature/s", rationale: "After the stroke the bat has settled when its sweet spot moves slower than this (about 0.5 m/s)." },
  "stroke.min_stride": { value: 0.12, unit: "× stature", rationale: "A front-foot movement this large counts as a stroke even when the hands are hidden." },
  "ffd.accept_body.min_probability": { value: 0.8, unit: "probability", rationale: "Bat or ball not seen: the same probability bar as full evidence, plus a wider margin, near-complete body evidence and a fully visible contact." },
  "ffd.accept_body.max_hands_up": { value: 0.13, unit: "× stature", rationale: "Read from the body alone, from any camera position, what tells a drive from a defence is that the hands are still up 0.7 s after their lowest point (from either end their speed can't be read; from the side it is read too soon when contact is guessed too soon): at most 0.10 in defences, 0.15 or more in drives (generated batters and a real batter's own movement)." },
  "ffd.accept_body.max_hands_high": { value: 0.25, unit: "× stature", rationale: "Hands this far above their lowest point 0.7 s later have swung through: never confirmed as a defence from the body alone. Every accepted defence is at most 0.13 (77 generated, a real batter's own, three real clips); four of a coach's five filmed drives read 0.21 to 0.46 (one of them had passed, at 0.36) and the fifth 0.10; generated full drives 0.38 to 0.76. Between 0.13 and this, a batter who lifts the bat after the ball can still be confirmed on a higher bar." },
  "ffd.accept_body.min_probability_hands_up": { value: 0.9, unit: "probability", rationale: "The hands stayed up, as in a drive (ffd.accept_body.max_hands_up): the rest must agree more before it is called a defence. A real batter's drive reached 0.83; real tracked defences read 0.935 and 0.955, so one who lifts the bat after the ball can still be confirmed (tests/real-movement.test.ts)." },
  "ffd.definition.min_stride": { value: 0.4, unit: "× stature", rationale: "The front-foot defence by its definition, from the side: feet this far apart when set. Films of a known front-foot defence read 0.49 to 0.60; of a back-foot one 0.11 to 0.14 (2027-01-02)." },
  "ffd.definition.min_head_drop": { value: 0.08, unit: "× stature", rationale: "…the head down into the stride: 0.09 to 0.19 in the same films; pulls and cuts at most 0.03." },
  "ffd.definition.max_head_drop": { value: 0.3, unit: "× stature", rationale: "…but not a batter down on one knee: a sweep reads 0.41." },
  "ffd.definition.min_hands_below_shoulders": { value: 0.1, unit: "× stature", rationale: "…and the hands stay this far below the shoulders after the ball. Front-foot defences read up to 0.17 below; every film of a known drive finishes 0.06 or more above them." },
  "ffd.definition.max_follow": { value: 0.05, unit: "× stature", rationale: "…having stopped dead: defences 0.00 to 0.03 where the hands are read well." },
  "ffd.definition.min_hands_seen": { value: 0.7, unit: "fraction", rationale: "…seen for most of that time: hands nobody saw can't have been seen to stop." },
  "ffd.accept_body.min_margin": { value: 0.5, unit: "probability", rationale: "Without the bat, a defence must beat the drive and every other shot by a wide margin (full evidence: 0.3)." },
  "ffd.accept_body.min_coverage": { value: 0.85, unit: "fraction", rationale: "Nearly every body and hand signal that this camera position can show must be observed." },
  "ffd.accept_body.min_contact_visibility": { value: 0.7, unit: "fraction", rationale: "A shot is decided at contact: through ±150 ms of it the stroke must be seen in this share of frames (read from the body alone: head, hips, front knee and front ankle; with bat and ball tracked: the body or the whole bat), or no verdict is given either way." },
  "ffd.reject.max_probability": { value: 0.12, unit: "probability", rationale: "Below this, the clip is confidently not a front-foot defence." },
  "ffd.reject.min_alternative": { value: 0.5, unit: "probability", rationale: "A different shot is reported only when one alternative (a shot, or a family of related shots) holds at least half the probability; probability spread over unrelated shots means the movement fits none of them: uncertain." },
  "ffd.reject.min_evidence_coverage": { value: 0.45, unit: "fraction", rationale: "Rejection may rest on fewer modalities than acceptance." },
  "ffd.named_label.min_probability": { value: 0.55, unit: "probability", rationale: "Name the alternative shot only when it clearly leads." },

  // Back-foot defence: the same strict, asymmetric gate, centred on the back-foot defence.
  "bfd.accept.min_probability": { value: 0.8, unit: "probability", rationale: "As the front-foot defence: acceptance is strict; false acceptance is release-blocking." },
  "bfd.accept.min_margin": { value: 0.3, unit: "probability", rationale: "The back-foot defence must clearly beat the runner-up (a pull, a front-foot defence)." },
  "bfd.accept_body.min_probability": { value: 0.8, unit: "probability", rationale: "Bat or ball not seen: the same probability bar, plus a wider margin and near-complete body evidence." },
  "bfd.accept_body.min_margin": { value: 0.5, unit: "probability", rationale: "Without the bat, a back-foot defence must beat a pull, a cut and a front-foot defence by a wide margin." },
  "bfd.accept_body.min_coverage": { value: 0.85, unit: "fraction", rationale: "Nearly every body and hand signal this camera position can show must be observed." },
  "bfd.reject.max_probability": { value: 0.12, unit: "probability", rationale: "Below this the clip is confidently not a back-foot defence." },
  "bfd.min_back_step": { value: 0.04, unit: "× stature", rationale: "Side-on, a back-foot defence goes back: the back foot travels toward the stumps (generated back-foot defences 0.08–0.2 × height; a stance and backlift under 0.02), or the front foot comes back toward it." },
  "bfd.min_front_back": { value: 0.05, unit: "× stature", rationale: "The front foot drawn back toward the back foot by at least this much also shows the batter went back." },
  "bfd.max_front_stride": { value: 0.25, unit: "× stature", rationale: "From either end of the pitch the stride comes from a 3D pose estimate that can't see a foot going back: it reads generated back-foot defences 0.06–0.21 × height forward, and real front-foot defences about 0.33. Past this the front foot strode toward the bowler." },
  "bfd.max_contact_before_landing_s": { value: 0.1, unit: "s", rationale: "Without bat and ball, contact is estimated from the hands. Every back-foot shot meets the ball after the back foot lands; an estimate more than this before the landing reads the stroke too early (generated back-foot defences with a low backlift were read as cuts that way), so no other shot is named on it." },
  "bfd.min_tall_for_front_shot": { value: 0.06, unit: "× stature", rationale: "A front-foot shot takes the head down (real front-foot defences 0.17–0.39 × height). With the head staying within this of its stance height, a reading of a front-foot shot (contact found late, after the ball dropped) is contradicted by the body: no other shot is named." },
  "bfd.max_head_drop": { value: 0.12, unit: "× stature", rationale: "A back-foot defence stays tall (head drop about 0–0.06 × height); front-foot defences drop the head 0.17–0.39. Past this it wasn't played off the back foot." },

  "bfd.photo.max_alongside": { value: 0.25, unit: "× stature", rationale: "A back-foot photo: the front foot drawn back alongside sits within 0.22 × height of the back foot; further out, with the head down, it is a front-foot stride (real front-foot defence photos 0.30 and over)." },
  "bfd.photo.min_head_height": { value: 0.8, unit: "× stature above the ankles", rationale: "Standing tall the head is about 0.9 × height above the ankles; real front-foot defence photos read 0.76–0.77 (side-on) with the front foot well out." },
  "bfd.photo.min_head_height_front": { value: 0.75, unit: "× stature above the ankles", rationale: "From either end of the pitch the feet's gap can't be seen; a head this low (a real front-foot defence from the bowler's end: 0.65) is down in a front-foot shot." },
  // The back-foot defence by its definition (backfoot-formula.ts), from any camera position.
  "bfd.formula.moving_speed": { value: 0.3, unit: "× stature/s", rationale: "The body (feet, hips' centre, head) moving slower than this is at rest, as the front-foot landing reads a foot at rest (0.33 × height/s)." },
  "bfd.formula.rest_share": { value: 0.2, unit: "fraction of the stroke's peak speed", rationale: "The set position: the body slowed below a fifth of its fastest for 0.1 s (and below the resting speed). A defence holds it; the ball is met there." },
  "pair.audio.min_prominence": { value: 3.5, unit: "robust z-score", rationale: "Two videos are the same ball only when their soundtracks line up at the offset the shot gives (the set position or contact in each), standing out this far from every other offset. A soundtrack against itself with a second microphone's tone and its own background noise stands out 3.6–10 down to noise as loud as the sounds themselves (simulated from the athlete's clips); different moments of one clip reach at most 2.7, and the athlete's side-on and front-on clips 1.7 at the offset their shots give (their bat-on-ball sounds don't coincide). Below it: not confirmed, never assumed." },
  "pair.audio.min_r": { value: 0.4, unit: "correlation", rationale: "…and the soundtracks must match there this well: several sounds coincide, not one by chance. 1,000 random pairs of different soundtracks (3–10 knocks, background noise up to loud): best match near the shot's offset at most 0.37 (99th percentile 0.24), so none accepted; 1,000 pairs of one soundtrack heard by a second phone (its own noise, loudness and delay): 99% match 0.4 or more. Real sound: two copies of one recording 0.99; a second phone simulated from the athlete's clips 0.6–0.95; the athlete's side-on and front-on clips 0.12." },
  "pair.audio.window_s": { value: 0.2, unit: "s", rationale: "The sounds may line up this far either side of the offset the pictures give: the shot's moment is read in each view to about 0.1 s, and sound reaches two phones some metres apart up to about 0.06 s apart." },
  "pair.audio.min_overlap_s": { value: 1, unit: "s", rationale: "At least this much of the two soundtracks must overlap at an offset for it to count: a shorter stretch can line up by chance." },
  "pair.motion.min_r": { value: 0.95, unit: "correlation", rationale: "Two angles of one ball only (the two-video option): when the sound doesn't clearly line up, two videos are the same ball if the hands' height over time (above the feet, as a share of the batter's height: vertical in the picture, so read alike from the side and from the front) follows the same course in both this closely near the offset their shots give. The athlete's side and front videos of one ball: 0.98 on every pose path (sound 0.12: the front phone, at the bowler's end, hears the bat faintly, and the sound is compressed by a messaging app). Their side video of a front-foot stride against the same front video: −0.51. International defences in 3D (KU CricShot 3D), one shot seen from the side and from the bowler's end: 85% reach 0.95 (median 0.998); two different defences of the same kind, each over its own length of time: 5% reach it (12% at 0.9). Movement can't tell two balls played identically apart; the sound still confirms when it is clear." },
  "pair.motion.window_s": { value: 0.4, unit: "s", rationale: "The movement may line up this far either side of the offset the shots give: each video reads its own set position or contact, and from the side and the front they differ by up to a few frames (the athlete's pair: 1.32 s from the shots, 1.13–1.15 s from the movement). On the 3D defences, 0.25 s keeps 79% of one-ball pairs and 0.6 s 90%, with two different balls at 4–5% either way." },
  "pair.motion.min_overlap_s": { value: 1.5, unit: "s", rationale: "The two videos must overlap at least this long at that offset, so the comparison spans the backlift, the step and the set, not only the stillness of the hold (the athlete's pair overlaps 2.3 s)." },
  "pair.view.front_min_depth_ratio": { value: 1.4, unit: "depth ÷ width", rationale: "Two angles of one ball only (the option on the Add screen): a video counts as filmed from the bowler's end when the camera-angle guess is confident (the body's depth at least 1.6× its width, with the head or the front side clear), or when it falls short on depth alone and its depth is still at least 1.4× its width while the head and the front side both clearly say front (pair.view.front_min_head_facing, and the front side nearer the camera by more than 8 cm a joint pair). The athlete's front clip reads 1.57–1.63 on the desktop pose paths and fell under 1.6 on their phone (refused although the guess was right), with the head facing the camera by 11–21 cm and the front side 19 cm nearer. On real movement through virtual cameras round the batter (642 international shots per camera position, KU CricShot 3D, read before the stroke as the app reads them): straight on 99% accepted, 10–20° off 83–99% (confident alone 72–99%), 25–30° 4–52% (1–37%); 35° off 6%, 40° 2% (confident alone 5%, 1%), 45° and wider never, behind never. Side-on is unchanged: confident only." },
  "pair.view.front_min_head_facing": { value: 0.08, unit: "m", rationale: "…and the head faces the camera by at least this much in most frames (the nose nearer than the shoulders: a batter watching the bowler from the bowler's end reads 10–20 cm; the athlete's front clip 11–21 cm). From 35–45° off the bowler's end the head reads 1–8 cm on most shots, so this keeps angled clips out (5 cm would let in 7% at 35°, 8 cm 6%)." },
  "bfd.elbow.min_confidence": { value: 0.85, unit: "pose confidence", rationale: "The front elbow's height is read only from frames where the pose model is sure it sees the elbow. A clearly seen elbow reads 0.9–1.0 (the athlete's clips from the bowler's end, and side-on before the arm rises). Side-on, where the front arm goes up past the head, the model guesses (0.65–0.85) and in all 13 versions of the athlete's side-on clip put the elbow at the bat handle, reading it level with the shoulder while it was well above it (seen from the bowler's end: 0.13 × height above)." },
  "bfd.elbow.min_forearm_share": { value: 0.3, unit: "of the forearm's clear length", rationale: "…and where the forearm in the picture keeps at least this share of its length in the clip's clearly seen frames (90th percentile): a misplaced elbow collapses onto the hands (the athlete's side-on clip: 0.19–0.56 of its length, with the model unsure of it). A correct elbow shortened by the camera angle drops below 0.3 in about one back-foot defence in twelve at the set (112 international back-foot defences in 3D through virtual cameras round the batter), so the share of clear frames over the hold decides: 6 of the 112 go ungraded (side-on and angled views; none from the bowler's end) and none is read wrong." },
  "bfd.elbow.min_clear_share": { value: 0.5, unit: "share of frames", rationale: "The elbow is graded only when it is clearly seen in at least half of the frames it is read from (the held set position, or the frames round a seen contact); otherwise it is reported as not seen from this angle rather than read from a guess." },
  "bfd.formula.after_window_s": { value: 0.6, unit: "s", rationale: "The hands and shoulders are watched this long after the set position: a defence holds its shape (the athlete's clips hold 0.9–1.4 s), while a pull, flick or punch swings on through it." },
  "bfd.formula.min_set_hold_s": { value: 0.3, unit: "s", rationale: "The set position is held: a defence keeps its finished shape after the ball (the athlete's clips hold 0.9–1.4 s). A pause mid-step (back foot down, front foot not yet in) lasts about 0.1–0.2 s and is not the set. A rest running to the clip's end counts as held." },
  "bfd.formula.max_misread_s": { value: 0.25, unit: "s", rationale: "A rest broken for no longer than this, with both feet where they were before it, is one rest: with one leg behind the other the tracker misreads a foot for up to about 0.25 s (films of a known movement, 2027-01-02). A step moves the feet to another place." },
  "bfd.formula.same_place": { value: 0.05, unit: "× stature", rationale: "The feet are where they were before a break in a rest: each ankle within this of it. Tracking holds a still foot to about 0.02 × height; the step back of a back-foot defence moves a foot 0.1 and more." },
  "bfd.formula.max_gap": { value: 0.25, unit: "× stature", rationale: "Side-on, the feet's gap along the pitch when set. Back-foot defences end with the front foot alongside (athlete's side-on clip 0.12); front-foot defences end a stride apart (3D estimates seen side-on: 5th percentile 0.33). Calibrated on real movement: 86 back-foot and 99 front-foot defences, 247 pulls, 357 drives and 351 flicks by international batters (KU CricShot 3D pose estimates, seen from the bowler's end and from virtual cameras round the batter), and the athlete's own back-foot defences (bowler's end and side-on phone video)." },
  "bfd.formula.max_gap_end": { value: 0.15, unit: "× stature", rationale: "From either end of the pitch the gap comes from the pose estimate's depth, which reads it shorter: back-foot defences median 0.09 (athlete's clips 0.08–0.09), front-foot defences 5th percentile 0.18. Calibrated on real movement: 86 back-foot and 99 front-foot defences, 247 pulls, 357 drives and 351 flicks by international batters (KU CricShot 3D pose estimates, seen from the bowler's end and from virtual cameras round the batter), and the athlete's own back-foot defences (bowler's end and side-on phone video)." },
  "bfd.formula.max_stance_dip": { value: 0.06, unit: "× stature", rationale: "The stance the shot is measured from is upright: the head within this of the tallest the batter stands in the clip. A held front-foot stride (head down 0.12 and more) or a trigger that dips the head (the athlete's front-on clip: 0.12) is never taken for it." },
  "bfd.formula.max_front_forward": { value: 0.05, unit: "× stature", rationale: "Side-on with the camera's movement known: a front foot that moved no more than this toward the bowler did not stride, wherever it ended (left out in front is a fault of the back-foot defence, graded by 'Front foot alongside')." },
  "bfd.formula.max_stride_before": { value: 0.4, unit: "× stature", rationale: "Feet this far apart before the stance the shot is measured from mean the shot was already played: what follows is the batter getting up and walking back. Before a real back-foot defence the feet are at most 0.32 apart (films of a known shot, a coach, match clips); a club player's sweep read 0.50 and a drive 0.59, both passed as one (2027-01-02)." },
  "bfd.formula.recovery_s": { value: 1.5, unit: "s", rationale: "How long before that stance such a stride still counts: a batter is back at the crease about a second after a shot (1.2 s after the sweep). Longer ago, it is walking in to take guard." },
  "bfd.formula.min_hands_seen": { value: 0.7, unit: "fraction", rationale: "Without the ball, the hands must be seen for most of the time after it to be seen to stop. Real back-foot defences 0.93 and more; a clip that ended 0.24 s later read 0.40 and was the batter walking back after a front-foot defence (2027-01-02)." },
  "bfd.formula.max_left_out": { value: 0.3, unit: "× stature", rationale: "Without the ball, a front foot left out in front is taken for a fault of a back-foot defence only up to this far from the back foot: a coach's filmed one reads 0.26, films of a known cut 0.33 to 0.37 and of a pull 0.40 to 0.53 (a cut had passed, 2027-01-02)." },
  "bfd.formula.max_follow_left_out": { value: 0.08, unit: "× stature", rationale: "…and only when the hands stop dead: within what the athlete's own defences read (0.03 to 0.08). The same films of a cut read 0.09 to 0.16." },
  "bfd.formula.max_ball_exit": { value: 2.8, unit: "× stature/s", rationale: "With the ball tracked after contact: a defence drops it dead off the bat, as the prototype bands of both defences have it (≤ 2.8 × height/s, about 5 m/s for a 1.75 m batter); an attacking stroke sends it away faster." },
  "bfd.formula.min_feet_away": { value: 0.05, unit: "× stature", rationale: "From the bowler's end, feet stepping back away from the camera rise in the picture (the camera looks down on the pitch): the athlete's front-on clips 0.07–0.11. A stride toward the camera lowers the front foot instead. Read in the picture, so the pose estimate's depth (which can read a stance's feet as side by side) isn't needed." },
  "bfd.formula.min_gap_closed": { value: 0.08, unit: "× stature", rationale: "Went back: the front foot drawn back toward the back foot closes the gap by this much (back-foot defences median 0.11, athlete's clips 0.14–0.16; front-foot defences never close it: 95th percentile −0.01). Calibrated on real movement: 86 back-foot and 99 front-foot defences, 247 pulls, 357 drives and 351 flicks by international batters (KU CricShot 3D pose estimates, seen from the bowler's end and from virtual cameras round the batter), and the athlete's own back-foot defences (bowler's end and side-on phone video)." },
  "bfd.formula.min_hips_back": { value: 0.1, unit: "× stature", rationale: "Or the weight going back: the hips move this much further back over the back foot (athlete's front-on clips 0.15–0.17; front-foot defences go the other way, median −0.10). Calibrated on real movement: 86 back-foot and 99 front-foot defences, 247 pulls, 357 drives and 351 flicks by international batters (KU CricShot 3D pose estimates, seen from the bowler's end and from virtual cameras round the batter), and the athlete's own back-foot defences (bowler's end and side-on phone video)." },
  "bfd.formula.max_hip_drop": { value: 0.04, unit: "× stature", rationale: "Stayed tall: when set the hips are no lower than this below the stance (back-foot defences 95th percentile 0.04; athlete's clips −0.09 to 0.00). A front-foot defence bends the front knee and sits lower. Calibrated on real movement: 86 back-foot and 99 front-foot defences, 247 pulls, 357 drives and 351 flicks by international batters (KU CricShot 3D pose estimates, seen from the bowler's end and from virtual cameras round the batter), and the athlete's own back-foot defences (bowler's end and side-on phone video)." },
  "bfd.formula.max_head_drop": { value: 0.12, unit: "× stature", rationale: "And the head, bowed over the ball, at most this below the stance (back-foot defences median 0.04; front-foot defences median 0.12–0.15 and the real front-foot defences of the front-foot build 0.17–0.39). Read when set: a trigger that dips the head on the way back is not the shot. Calibrated on real movement: 86 back-foot and 99 front-foot defences, 247 pulls, 357 drives and 351 flicks by international batters (KU CricShot 3D pose estimates, seen from the bowler's end and from virtual cameras round the batter), and the athlete's own back-foot defences (bowler's end and side-on phone video)." },
  "bfd.formula.max_hands_above_shoulders": { value: 0.1, unit: "× stature", rationale: "A defence meets the ball at waist to chest height and holds it; the hands then stay below the shoulders (athlete's clips −0.01 to 0.08: the front elbow high, the hands under the chin). A pull, hook or lofted shot takes them higher." },
  "bfd.formula.max_hands_sweep": { value: 0.15, unit: "× stature", rationale: "The hands stay in front of the body: they sweep across it at most this far (back-foot defences median 0.10; flicks median 0.25, pulls 0.37: their 5th percentiles 0.08 and 0.27; athlete's clips 0.11–0.14). From either end: across the picture; side-on: the pose estimate's depth. Calibrated on real movement: 86 back-foot and 99 front-foot defences, 247 pulls, 357 drives and 351 flicks by international batters (KU CricShot 3D pose estimates, seen from the bowler's end and from virtual cameras round the batter), and the athlete's own back-foot defences (bowler's end and side-on phone video)." },
  "bfd.formula.max_shoulder_turn": { value: 36, unit: "degrees", rationale: "The shoulders stay side-on: the shoulder line turns at most this far during the stroke (athlete's clips 15–31°, mirrored copies included; flicks median 80°, 5th percentile 43°; pulls 5th percentile 111°). Back-foot defences of the 3D set turn more (median 42°): the limit keeps flicks out at the cost of some of them, which are then not confirmed without the bat and ball. Calibrated on real movement: 86 back-foot and 99 front-foot defences, 247 pulls, 357 drives and 351 flicks by international batters (KU CricShot 3D pose estimates, seen from the bowler's end and from virtual cameras round the batter), and the athlete's own back-foot defences (bowler's end and side-on phone video)." },
  "bfd.formula.min_shoulder_line": { value: 0.6, unit: "fraction of the stance's length", rationale: "A shoulder line looking under this share of its stance length (one shoulder hidden behind the other, or misplaced) gives no direction for that frame." },
  "bfd.formula.max_follow": { value: 0.15, unit: "× stature", rationale: "Soft hands: in the 0.3 s after the set position the hands move at most this far (athlete's clips 0.03–0.08). A punch, drive or flick carries them on through the ball; without real time between frames (the 3D set has none) this is the check that separates them." },

  // Photos
  "photo.min_forward_spread": { value: 0.25, unit: "× stature", rationale: "Feet no further apart than a stance (about 0.2–0.3 × height) mean the front foot hasn't stepped toward the ball." },
  "photo.min_resemblance": { value: 0.35, unit: "share of checks", rationale: "Below about a third of the position checks met, the photo doesn't resemble a defence (a pull or a cut at contact meets one or two)." },

  // Composite index
  "index.min_domains": { value: 5, unit: "domains", rationale: "A composite needs most domains measured." },

  // Baseline
  "baseline.min_deliveries": { value: 6, unit: "valid deliveries", rationale: "Fewer than six cannot describe a personal distribution." },
} as const satisfies Record<string, Threshold>;

export type ThresholdId = keyof typeof THRESHOLDS;
export const th = (id: ThresholdId): number => THRESHOLDS[id].value;

const PROVISIONAL = "Align provisional coaching range v0.1 (coach-authored, not yet validated)";
const ADULT = "Adult club-level batters, medium pace, side-on capture";

export interface MetricDefinition {
  id: string;
  name: string;
  domain: "alignment" | "setup" | "footwork" | "head_trunk" | "sequence" | "bat_contact" | "outcome";
  unit: string;
  decimals: number;
  phase: string;
  meaning: string;
  relevance: string;
  range: { lo: number; hi: number } | null;
  /** Filmed or photographed along the pitch, the line is read sideways, against this range. */
  rangeSideways?: { lo: number; hi: number };
  /** "side_view": needs the forward axis in the image plane (side-on camera). */
  requires: Array<"body" | "bat" | "ball" | "depth" | "timing" | "scale" | "contact" | "bounce" | "baseline" | "side_view">;
  /** Weight in the secondary technique index, 0 = excluded. */
  weight: number;
  /** "lower is better" style hint used only for wording. */
  direction: "band" | "lower" | "higher";
  /** Measured only from a video (needs movement) or only from a photo. */
  only?: "video" | "photo";
  /** Where the range comes from, shown with the check. */
  basis?: string;
}

export { BFD_METRIC_VERSION };

export const METRICS: MetricDefinition[] = [
  // The line: front shoulder, head and front knee over the front foot from landing to
  // contact, arriving together. The defence's defining position, in any camera position.
  {
    id: "line_head",
    name: "Head over the ball",
    domain: "alignment",
    unit: "× stature",
    decimals: 2,
    phase: "Contact",
    meaning: "Where your head is relative to your front ankle at contact. Side-on: how far forward of it (toward the bowler). From either end of the pitch: how far toward the off side of it, over the line of the ball.",
    relevance: "The head leads the line. Over the ball, the eyes see its last movement and the bat comes down under them; behind it or falling away, the bat follows the head off the line.",
    range: { lo: LINE_BANDS.forward.head[0], hi: LINE_BANDS.forward.head[1] },
    rangeSideways: { lo: LINE_BANDS.sideways.head[0], hi: LINE_BANDS.sideways.head[1] },
    requires: ["body", "contact"],
    weight: 1.4,
    direction: "band",
    basis: LINE_SOURCE,
  },
  {
    id: "line_shoulder",
    name: "Front shoulder in the line",
    domain: "alignment",
    unit: "× stature",
    decimals: 2,
    phase: "Contact",
    meaning: "Where your front shoulder is relative to your front ankle at contact (side-on: forward of it; from either end: toward the off side of it).",
    relevance: "The front shoulder leads the body into the line of the ball and stays over the front foot; a shoulder left behind or swinging away pulls the bat across the line.",
    range: { lo: LINE_BANDS.forward.shoulder[0], hi: LINE_BANDS.forward.shoulder[1] },
    rangeSideways: { lo: LINE_BANDS.sideways.shoulder[0], hi: LINE_BANDS.sideways.shoulder[1] },
    requires: ["body", "contact"],
    weight: 1.3,
    direction: "band",
    basis: LINE_SOURCE,
  },
  {
    id: "line_knee",
    name: "Front knee over the front foot",
    domain: "alignment",
    unit: "× stature",
    decimals: 2,
    phase: "Contact",
    meaning: "Where your front knee is relative to your front ankle at contact (side-on: forward of it; from either end: toward the off side of it).",
    relevance: "The knee over the foot is the base of the line: it takes the weight forward and lets the head go over the ball without falling.",
    range: { lo: LINE_BANDS.forward.knee[0], hi: LINE_BANDS.forward.knee[1] },
    rangeSideways: { lo: LINE_BANDS.sideways.knee[0], hi: LINE_BANDS.sideways.knee[1] },
    requires: ["body", "contact"],
    weight: 1.1,
    direction: "band",
    basis: LINE_SOURCE,
  },
  {
    id: "line_held",
    name: "Held in line to contact",
    domain: "alignment",
    unit: "share of frames",
    decimals: 2,
    phase: "Front-foot landing → contact",
    meaning: "From the moment your front foot lands until the bat meets the ball, the share of frames in which your head, front shoulder and front knee are all in line over the front foot.",
    relevance: "The line has to be there when the ball arrives, not just pass through it: a line that is still forming at contact means the head or the shoulder is still moving as you play.",
    range: { lo: 0.7, hi: 1 },
    requires: ["body", "contact"],
    weight: 1.2,
    direction: "higher",
    only: "video",
    basis: "Coaching: the head and front shoulder lead into the line and hold it until contact. Provisional threshold.",
  },
  {
    id: "sync_spread",
    name: "Foot, knee and shoulder together",
    domain: "alignment",
    unit: "ms",
    decimals: 0,
    phase: "Stride → contact",
    meaning: "The time between the first and the last of your front foot, front knee and front shoulder arriving in their set position. The knee arrives when it has taken your weight: when your hips stop lowering.",
    relevance: "The three move as one: the foot lands as the knee takes the weight and the shoulder arrives over it. One arriving well before or after the others breaks the line.",
    range: { lo: 0, hi: 150 },
    requires: ["body", "contact"],
    weight: 1,
    direction: "lower",
    only: "video",
    basis: "Coaching: front foot, front knee and front shoulder arrive together. Provisional threshold: 150 ms is about one stride's settling time; one frame of measurement error each.",
  },
  {
    id: "set_late",
    name: "Set before the ball arrives",
    domain: "alignment",
    unit: "ms",
    decimals: 0,
    phase: "Contact",
    meaning: "How long after contact the last of your front foot, front knee and front shoulder was still moving into position. 0 = all set before the bat met the ball.",
    relevance: "Skilled batters land the front foot and settle before contact; still arriving as the ball is played means the position is set by the ball, not by you.",
    range: { lo: 0, hi: 70 },
    requires: ["body", "contact"],
    weight: 1,
    direction: "lower",
    only: "video",
    basis: "Skilled batters' front foot lands just before contact. Allowance: about two frames at 30 fps for the contact estimate. Provisional.",
  },
  {
    id: "decision_timing",
    name: "Decision timing",
    domain: "setup",
    unit: "ms",
    decimals: 0,
    phase: "Bounce",
    meaning: "When the front foot starts moving, relative to the ball's bounce. Negative means before bounce.",
    relevance: "Early commitment gives time to get the head and front foot to the line of the ball.",
    range: { lo: -260, hi: 40 },
    requires: ["body", "ball", "bounce", "timing"],
    weight: 1,
    direction: "band",
  },
  {
    id: "stride_length",
    name: "Front-foot stride",
    domain: "footwork",
    unit: "× stature",
    decimals: 2,
    phase: "Front-foot plant",
    meaning: "How far the front foot travels toward the bowler, as a fraction of standing height.",
    relevance: "Reaching toward the pitch of the ball smothers movement off the surface.",
    range: { lo: 0.3, hi: 0.46 },
    requires: ["body"],
    weight: 1.2,
    direction: "band",
    only: "video",
    basis: "Coaching: stride to the pitch of the ball. Provisional numbers.",
  },
  {
    id: "foot_spread",
    name: "Front-foot stride (foot to foot)",
    domain: "footwork",
    unit: "× stature",
    decimals: 2,
    phase: "Contact",
    meaning: "Distance from the back ankle to the front ankle along the pitch, as a fraction of standing height.",
    relevance: "A long stride gets the front foot and head to the pitch of the ball.",
    range: { lo: 0.5, hi: 1.0 },
    requires: ["body", "contact", "side_view"],
    weight: 0,
    direction: "band",
    only: "photo",
    basis: "Stance width (about 0.2–0.3 × height) plus the 0.30–0.46 front-foot stride; above 1.0 the batter is over-stretched. Provisional.",
  },
  {
    id: "front_knee_flexion",
    name: "Front-knee angle",
    domain: "footwork",
    unit: "°",
    decimals: 0,
    phase: "Contact",
    meaning: "Interior angle at the front knee (180° = straight leg).",
    relevance: "A flexed front knee lets the head travel forward and down over the ball.",
    range: { lo: 90, hi: 152 },
    requires: ["body", "contact"],
    weight: 1,
    direction: "band",
    basis: "Coaching: a clearly bent front knee (under ~150°). Below 90° the hips sink below the knee, a collapsed base. Skilled batters get lower and further forward than less-skilled ones (Taliep et al., 2007).",
  },
  {
    id: "back_knee_extension",
    name: "Back leg",
    domain: "footwork",
    unit: "°",
    decimals: 0,
    phase: "Contact",
    meaning: "Interior angle at the back knee (180° = straight leg).",
    relevance: "A long back leg, heel lifting, lets the weight go fully onto the front foot.",
    range: { lo: 135, hi: 180 },
    requires: ["body", "contact", "side_view"],
    weight: 0.6,
    direction: "band",
    basis: "Coaching: back leg extended, back heel raised. Provisional numbers.",
  },
  {
    id: "weight_forward",
    name: "Weight over front foot",
    domain: "footwork",
    unit: "0–1",
    decimals: 2,
    phase: "Contact",
    meaning: "Where the estimated centre of mass sits between back foot (0) and front foot (1).",
    relevance: "Weight forward keeps the bat and head over the ball rather than falling back.",
    range: { lo: 0.55, hi: 0.9 },
    requires: ["body", "contact"],
    weight: 1,
    direction: "band",
    basis: "Coaching: weight over the front knee. Skilled batters keep their centre of mass further forward at contact (Taliep et al., 2007). Provisional numbers.",
  },
  {
    id: "head_speed_contact",
    name: "Head stillness at contact",
    domain: "head_trunk",
    unit: "× stature/s",
    decimals: 2,
    phase: "±100 ms around contact",
    meaning: "Net head travel across the 200 ms around contact, as speed. Lower is stiller.",
    relevance: "A still head improves judgement of line and bounce at the moment of contact.",
    range: { lo: 0, hi: 0.32 },
    requires: ["body", "contact", "timing"],
    weight: 1.2,
    direction: "lower",
  },
  {
    id: "trunk_inclination",
    name: "Forward trunk lean",
    domain: "head_trunk",
    unit: "°",
    decimals: 0,
    phase: "Contact",
    meaning: "Angle of the hip-to-shoulder line from vertical, leaning toward the bowler.",
    relevance: "Leaning into the shot takes the head forward over the ball.",
    range: { lo: 12, hi: 55 },
    requires: ["body", "contact"],
    weight: 0.8,
    direction: "band",
    basis: "Coaching: lean into the ball. Less-skilled batters stay more upright at contact (Taliep et al., 2007); falling over is caught by the head and weight checks. Provisional numbers.",
  },
  {
    id: "hands_ahead_of_knee",
    name: "Hands ahead of front knee",
    domain: "bat_contact",
    unit: "× stature",
    decimals: 2,
    phase: "Contact",
    meaning: "Forward distance of the hands from the front knee. Positive = hands ahead, bat angled down.",
    relevance: "Hands ahead of the pad angle the bat down, so the ball goes into the ground.",
    range: { lo: 0, hi: 0.3 },
    requires: ["body", "contact", "side_view"],
    weight: 0.8,
    direction: "band",
    basis: "The defence meets the ball with the bat about 27° forward of vertical (Stretch et al., 1998), which puts the hands about 0.1–0.25 × height ahead of a ball met beside the front knee.",
  },
  {
    id: "pelvis_thorax_separation",
    name: "Pelvis–thorax separation",
    domain: "sequence",
    unit: "°",
    decimals: 0,
    phase: "Downswing",
    meaning: "Peak rotation difference between hip and shoulder axes.",
    relevance: "Large separation suggests an attacking, rotational stroke rather than a block.",
    range: { lo: 0, hi: 20 },
    requires: ["body", "depth"],
    weight: 0.6,
    direction: "lower",
  },
  {
    id: "bat_angle_contact",
    name: "Bat angle at contact",
    domain: "bat_contact",
    unit: "° from vertical",
    decimals: 0,
    phase: "Contact",
    meaning: "How far the bat is tilted from vertical when it meets the ball.",
    relevance: "An angled bat, handle ahead of the blade, sends the ball down into the ground.",
    range: { lo: 14, hi: 40 },
    requires: ["bat", "contact"],
    weight: 1.2,
    direction: "band",
    basis: "Measured in forward defences: 62.6 ± 6.5° from horizontal, i.e. about 27° forward of vertical (drive: 78°) (Stretch et al., 1998). Range: mean ± 2 SD.",
  },
  {
    id: "contact_ahead_of_knee",
    name: "Contact point vs front knee",
    domain: "bat_contact",
    unit: "× stature",
    decimals: 2,
    phase: "Contact",
    meaning: "Forward distance of the contact point from the front knee. Negative = beside or behind the pad.",
    relevance: "Meeting the ball beside or just ahead of the front pad keeps it under the eyes.",
    range: { lo: -0.06, hi: 0.1 },
    requires: ["body", "bat", "contact", "side_view"],
    weight: 1,
    direction: "band",
  },
  {
    id: "bat_speed_contact",
    name: "Bat speed at contact",
    domain: "bat_contact",
    unit: "m/s",
    decimals: 1,
    phase: "Contact",
    meaning: "Speed of the bat's sweet-spot region at contact.",
    relevance: "A defence absorbs the ball; high bat speed suggests a drive or pushed defence.",
    range: { lo: 0, hi: 6 },
    requires: ["bat", "contact", "timing", "scale", "side_view"],
    weight: 1,
    direction: "lower",
  },
  {
    id: "bat_pad_gap",
    name: "Bat–pad gap",
    domain: "bat_contact",
    unit: "cm",
    decimals: 0,
    phase: "Contact",
    meaning: "Smallest lateral gap between bat and front pad near contact.",
    relevance: "A closed gap stops the ball deflecting between bat and pad.",
    range: { lo: 0, hi: 12 },
    requires: ["body", "bat", "depth"],
    weight: 0.8,
    direction: "lower",
  },
  {
    id: "ball_exit_speed",
    name: "Ball speed off the bat",
    domain: "outcome",
    unit: "m/s",
    decimals: 1,
    phase: "Post-contact",
    meaning: "Speed of the ball in the first frames after contact.",
    relevance: "A controlled defence deadens the ball; a fast exit suggests hard hands.",
    range: { lo: 0, hi: 8 },
    requires: ["ball", "contact", "timing", "scale", "side_view"],
    weight: 0.9,
    direction: "lower",
  },
  {
    id: "repeatability",
    name: "Repeatability",
    domain: "outcome",
    unit: "",
    decimals: 2,
    phase: "Across deliveries",
    meaning: "How consistent the key measures are across your valid deliveries.",
    relevance: "Repeatable movement is what turns practice into match performance.",
    range: null,
    requires: ["baseline"],
    weight: 0,
    direction: "higher",
  },
];

export const RANGE_SOURCE = { kind: "provisional_coaching" as const, cohort: ADULT, source: PROVISIONAL };

/** Every measure of every shot, for lookups by id (weights, direction). */
export const ALL_METRICS: MetricDefinition[] = [...METRICS, ...BFD_METRICS];

export const DOMAIN_LABELS: Record<MetricDefinition["domain"], string> = {
  alignment: "The line and its timing",
  setup: "Setup and perception",
  footwork: "Footwork and base",
  head_trunk: "Head and trunk control",
  sequence: "Kinetic sequence",
  bat_contact: "Bat path and contact",
  outcome: "Outcome and repeatability",
};

export const INDEX_WEIGHTS_VERSION = "index-weights-0.2.0";

export const REGISTRY_HASH = sha256(
  canonicalJson({
    ENGINE_VERSION,
    METRIC_VERSION,
    CLASSIFIER_VERSION,
    POSE_MODEL,
    THRESHOLDS,
    METRICS,
    FRONTAL_METRICS,
    INDEX_WEIGHTS_VERSION,
    BFD_METRIC_VERSION,
    BFD_METRICS,
  }),
).slice(0, 16);
