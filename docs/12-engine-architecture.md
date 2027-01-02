# 12 · Engine architecture: category specs, the result contract, and the regression gate

Written 2026-11-10. Says what is built, what was measured, and what is only proposed.

## Why

The same engine gave different answers on different uploads, and fixes made for one clip did not
carry to the next. Looking for the cause in the code and measuring it on generated movement:

1. **No clip-specific code was found.** No file names, fixture ids, athlete conditions or
   coordinate patches in `src/engine` or `src/lib/capture`. Time is measured in seconds and
   distances in body heights almost everywhere. Mirroring, resizing and moving every timestamp
   change nothing at all (70 of 70 synthetic cases each).
2. **What does move is the event markers and the reason given for not confirming a shot**, when
   the same movement is read at another frame rate or from a later start:
   - `events.ts` places Trigger and the back foot's first movement at the *first single frame*
     whose foot speed crosses a limit. Speed from one frame to the next amplifies tracking noise,
     so one noisy frame fires it: Trigger moved by up to ~400 ms between 120 and 60 fps of one
     movement while claiming 75% confidence.
   - The detectors hold inline limits that are not in the registry (`0.35 × stature/s`,
     `0.08`, `0.12`, `0.06 × stature`) and a stance baseline of "the first 15% of the clip's
     frames", which depends on where the clip happens to start.
   - Contact and Follow fall on the same frame (even on the reference fixture) with no reason
     given.
   - The engine takes time as `frame ÷ fps`. Nothing checked that the frame times agree.
3. **There was nothing to stop a one-clip fix.** Tests checked fixtures one at a time; none asked
   whether two recordings of one movement get one answer.

Accept / don't-accept never flipped in any comparison. The instability is in markers, in
speed-type measures and in which abstention reason is given.

## What is built

```
observation ─► timebase check ─► capture gate ─► scene ─► events ─► identity ─► grading
                (timebase.ts)                                (CategorySpec decides wording,
                                                              phases, abstention outcome)
payload (align.analysis/1, unchanged) ─► buildResult() ─► AnalysisResult (aline.result/1) ─► report
```

| Piece | Where | State |
|---|---|---|
| Category specs (id, version, views, signals, phases, order, metrics with prerequisites, acceptance thresholds by name, abstention table, limitations) | `src/engine/category.ts` | Built for both defences. `analyze.ts` reads abstention wording and recapture advice from them. |
| Timebase check and resampler | `src/engine/timebase.ts` | Check is reported in every result. The resampler is tested but **not** applied in the capture path (see limits). |
| Result contract: open-set outcome, alternatives, events with state / confidence / uncertainty / sources, phase order, measures tied to events and frames, withheld claims, confidence per layer, versions, hash | `src/engine/result.ts` | Built. A projection of the stored payload plus the observation: old saved reports get it too. |
| Evidence timeline and "How sure each part is" | `src/components/report/phase-timeline.tsx`, `result-panel.tsx` | Built, reading the contract only. |
| Transforms, relations, the labelled synthetic set | `src/engine/eval/*` | Built. |
| Regression gate and slice report | `tests/metamorphic.test.ts`, `tests/baselines/metamorphic.json`, `scripts/eval/metamorphic.probe.ts`, `golden.probe.ts` | Built. |

The stored payload and its `result_hash` are byte-identical to before on all 156 fixture and
population cases (`scripts/eval/golden.probe.ts`, run before and after).

### Open-set outcomes

`accepted` · `recognised_other_supported` · `recognised_unsupported` · `unknown_action` ·
`ambiguous` · `insufficient_evidence` · `capture_failed`. Each abstention reason maps to one of
them in the category's own table. Grading happens only on `accepted` (tested). The shot the
batter chose is recorded as `intended`; it is never the classifier's answer.

### Events

Every phase of the category is reported, found or not: `detected`, `inferred`, `corrected`
(placed by hand) or `missing` with the reason. Uncertainty (± frames, and ms) is the larger of:

- half a frame + (1 − confidence) × the stretch the detector reads + half the frames around the
  moment in which the body parts it rests on were hidden; and
- **stability**: how far the marker moves when the same clip is read again at half its frame
  rate (even frames, then odd frames). Measured on the clip, not assumed. A marker that moves
  further than its own detector's window is shown as estimated, with the distance.

The first part is a stated heuristic (`event-uncertainty-0.2.0`). **It has not been checked
against hand-labelled frames.**

## Evaluation (synthetic movement only)

70 generated cases: 5 shot families × asked as each defence × 30/60/120/240 fps × both hands ×
side-on and bowler's end × with and without bat and ball (one condition changed at a time).

| Relation | Holds |
|---|---|
| Mirrored (other hand) | 70/70 |
| Half / double resolution | 70/70, 70/70 |
| All timestamps moved | 70/70 |
| Clip starts 50 ms later | 67/70 |
| Half the frame rate (≥ 60 fps left) | 43/50 |
| Variable frame rate, put on an even grid | 34/50 |
| Graded ↔ not graded flips, any relation | 0 |
| Another shot accepted as the requested one | 0 |
| Supported shot accepted | 12/14 (2 abstentions) |
| Bat/ball measures reported without bat/ball | 0 |

Before the stability term, "clip starts later" held 60/70, half rate 17/50, variable rate 12/50:
the gain is the uncertainty becoming honest, **not** the detectors becoming steadier.

**This shows consistency on generated movement. It is not evidence of accuracy on real
athletes.** Real clips are still evaluated outside the repo (`scripts/eval/run.mjs`, `pairs.mjs`)
and were not available in the session that wrote this.

### The rule for any threshold or detector change

1. Run `npx vitest run tests/metamorphic.test.ts`. A relation that held and now breaks fails
   the build. The list of known breaks may shrink, never grow.
2. Run the slice report before and after and put both tables in the change:
   `METAMORPHIC_OUT=out.txt npx vitest run --config scripts/eval/vitest.config.ts scripts/eval/metamorphic.probe.ts`
3. Then the real-media matrix (`real-media-eval` skill). A change justified by one clip is not
   accepted.

## Limits, and why they remain

- **Contact, Top, Plant and Follow are placed as before** (Trigger and Back foot were made
  steady in 0.9.0, below). Contact decides the verdict; changing it needs labelled real clips.
- **The resampler is not in the capture path.** Capture already samples on an even grid, and
  event frames are tied to media times and hand marks there; resampling at ingestion needs those
  moved together and tested in the browser on real variable-rate clips.
- **Slow-motion files** (240 fps saved as 30 fps playback) are not detected: their seconds are
  stretched.
- **Camera view and handedness confidence** are not in the contract: neither is produced as a
  number today.
- **The classifier is uncalibrated** and says so everywhere it is shown.

## Phase 2 groundwork (2026-11-10): what was measured before touching a detector

**No detector was changed.** No labelled real clips existed in the session, and a detector is not
to be tuned on generated movement.

### Which results depend on which event (`scripts/eval/sensitivity.probe.ts`)

Each event moved by ±25 and ±100 ms, the whole analysis run again (fixtures, both defences, the
three real tracks in `tests/assets/real`):

| Event moved | Measures that change | Classifier features | Verdict |
|---|---|---|---|
| Trigger | none | none | never |
| Plant | none (the line's own arrival detection in `alignment.ts` is what measures use) | none | never |
| Follow | none | none | never |
| Back foot | none | none | never |
| Top | none | `hands_rise` | reason changed on one real track at 100 ms |
| Bounce | `decision_timing` | `length_short` | never |
| **Contact** | **all 31 that are measured at or around contact**, front- and back-foot | 15 of them | **yes, already at 25 ms** |

So Trigger, Plant, Follow and Back foot are display markers; **Contact is the keystone.** On the
real track `sq` (body only, Contact estimated, ±100 ms stated) moving Contact 25 ms later turns
"can't confirm" into an accepted defence. That is the cross-video inconsistency in one line:
where the body-only Contact lands decides the verdict, inside its own uncertainty. Hardening
starts there, not with Trigger.

### Why 12 of 14 supported synthetic shots are accepted

Both misses are back-foot defences that abstain; neither is graded wrongly.

1. *Side-on, body only* → "not a dead bat". Without bat and ball, Contact is placed at the set
   position, 100 ms before the true contact (808 vs 908 ms). The dead-bat check then reads the
   hands still travelling to the ball as a follow-through. The same clip with bat and ball is
   accepted, and moving its Contact 100 ms earlier reproduces the same abstention.
2. *Bowler's end, bat and ball* → "stride". From that view the feet's separation along the pitch
   comes from the monocular 3D estimate and is held to a tighter limit (0.15 × height against
   0.25 side-on); it read 0.183, and "went back" 0.044 against 0.08. In the generated population
   **no** back-foot defence from the bowler's end or behind is accepted (0 of 36), so this is
   either the generator's depth noise or a real gap from that view. Only real clips can say which.

### Cost of the result contract (`scripts/eval/perf.probe.ts`, `[align:time] result contract`)

It reads stored tracks. **Pose, bat and ball inference are not repeated**; only the scene and the
event stage are, on two half-rate copies.

| Clip | analyze | contract | of which half-rate re-detection |
|---|---|---|---|
| 240 frames, 120 fps | 32 ms | 5 ms | 1.7 ms |
| 480 frames, 240 fps | 64 ms | 13 ms | 4 ms |
| real, 101 frames, 30 fps | 12 ms | 3 ms | 0.8 ms |
| real, 1331 frames (44 s) | 137 ms | 50 ms | 19 ms |

In Chromium at phone width it is 5–25 ms unthrottled, 20–70 ms at 4× CPU slowdown and up to
~90 ms at 6× (development build), once per report opened.

### Saved sessions, PDFs, progress, sample reports

The stored payload is byte-identical (156 cases), so PDFs, progress and the sessions list, which
read only the payload, are unaffected. The contract is built when a report opens, so old saved
sessions get it too; it tolerates payloads that lack fields added since (`requested_shot`,
`camera_view`, …) and an observation it can't re-read (tested), falling back to the payload.
Not exercised: opening a session actually saved by an older production build in a browser.

### The real-media evaluation path

`scripts/eval/dataset/README.md`: manifest and schema (`src/engine/eval/dataset.ts`), the
labelling page (`scripts/eval/label.html`), the dataset CLI (`dataset.mjs`), the runner
(`real.probe.ts`), leave-one-athlete-out and the before/after gate (`src/engine/eval/real.ts`,
`compare-reports.mjs`), and the seam a candidate detector plugs into (`AnalyzeOptions.eventDetector`,
`src/engine/eval/detectors.ts`).

## Engine 0.9.0 (2026-11-10): steady Trigger and Back-foot markers, every event limit registered

Asked for without labelled real clips, so the evidence is generated movement plus the three real
tracks in the repo. Stated as that, not as validation.

**Changed**

- Trigger and the back foot's first movement are placed where the foot *keeps moving* for 80 ms
  (`events.foot.sustain_s`), not at the first single frame that reads fast (`steadyFootMarkers`,
  `detectEvents` in `events.ts`). Only the time of a marker that was already found changes.
- All ten limits that were inline in `events.ts` are in the registry with their reasons
  (`events.foot.*`, `events.contact.*`, `events.bat.*`), values unchanged.

**Evidence** (`scripts/eval/foot-markers.probe.ts`; truth = the same movement generated without
tracker noise at 240 fps)

| | Old rule | Steady rule |
|---|---|---|
| Trigger error, median / 90th percentile | 55 / 409 ms | 38 / 67 ms |
| Back foot error, median / 90th percentile | 55 / 288 ms | 25 / 50 ms |
| Trigger moves at half the frame rate, 90th percentile | 384 ms | 175 ms |
| Back foot moves at half the frame rate, 90th percentile | 317 ms | 41 ms |
| Real tracks (3, no truth): Trigger | 40, 133, 133 ms | 0, 133, 133 ms |

- **Nothing a batter is told changes**: verdict, reason, headline, every measure, classifier
  feature, plan and every other event are identical with the old and the new markers on all
  fixtures, 80 population cases, the 70 evaluation cases and the three real tracks asked as both
  defences (`tests/foot-markers.test.ts`). Verdicts and reasons are identical to the original
  snapshot on all 156 golden cases.
- **Ratchet**: known breaks 26 → 21; "clip starts later" 67 → 69 of 70, variable frame rate 34 →
  37 of 50. None new.

**Tried and not adopted**

- *Plant* by the same rule, with the stance taken from a still interval instead of the first 15%
  of the clip: no better on generated movement (median 21 → 25 ms) and it moved by 1.3 s on a
  real track read at 15 fps where the old rule did not move. Plant keeps the old rule.

- *Withholding a grade when the answer isn't steady* (body only, Contact estimated, the grade
  different with Contact at either end of its stated timing). It can only withhold, never grant,
  and the two real accepted defences in the repo held. But on the project's own gates it cut
  "confirms defences from body and hands" from at least 95% to 0% (`tests/gates.test.ts`) and 50%
  (`tests/population.test.ts`): most phone clips would read "can't confirm". Reverted. Either the
  stated ±0.1 s for an estimated Contact is too wide or body-only grades really are that
  fragile; only labelled clips can say which.

**Added instead (display only)**

- "Answer steady: yes / borderline" in "How sure each part is" (`src/engine/sensitivity.ts`),
  shown only where Contact is estimated, worked out after the report has drawn. It changes no
  result. On the real tracks: the two accepted defences steady, the unstable clip borderline.
- No milliseconds in the timeline's notes or labels (standing rule 8): seconds.

**Not changed, and why**

- *Contact*. It decides the verdict, so any change to it is a change to acceptance (see the
  reverted attempt above). Without labelled real clips there is no way to tell a better Contact
  from a different one.
- *Bat and ball found automatically*: needs a detection model and labelled frames.
- *Slow motion*: telling a 240 fps file played at 30 from a slow shadow drill needs real examples
  of both; a guess would refuse real drills.
- *More shots*, *calibration*, *ranges fitted to players*: all need real data.
- *Back-foot defence from the bowler's end in the generated set*: not an engine gap. Its limit
  (0.15 × height) was set on real footage, where the pose estimate reads the feet's gap shorter
  (median 0.09); the generator doesn't model that. The case is now marked "unmodelled"
  (`eval/suite.ts`); supported shots accepted: 12 of 13.

## Engine 0.9.1 (2026-12-25): the bat's tilt from along the pitch is shown, not graded

Found while rewriting the coaching pictures: a front-foot defence filmed from the bowler's end, with
the bat marked, could be told its bat was "too upright", and that became the one thing to fix. From
along the pitch the picture shows only the bat's **sideways** tilt, so a straight bat always reads as
upright; whether it leans over the ball cannot be seen from there. The range (14 to 40 degrees) was
written for the side view, and the measure's own note already said so.

- `FRONTAL_UNGRADED` now includes `bat_angle_contact`: the value is shown, never graded, and is
  never the fix or a strength. Side-on, nothing changes. No threshold, range, detector or gate was
  touched.
- Of the 156 golden cases exactly five change (`front_on_ffd`, `pop_ffd_14`, `pop_ffd_28`,
  `pop_ffd_49`, `pop_ffd_57`: front-foot defences seen from the end, with a tracked bat), each with
  the same verdict and the same reason as before; only that check, and what it fed, moved.
- Registry `b64fd16aac5ee1bc` (`20261225000100_registry_engine_0_9_1.sql`): the version, and one more name
  in the list of measures not graded from along the pitch. Applied to Supabase, its content the file's own.
- Not checked on real clips: none were in the session. A bat is only tracked once the batter marks it.

## Engine 0.9.2 (2026-12-26): a drive that passed as a defence

The generated movements every gate used are scripted poses. Played a real batter's own movement instead
(`src/engine/fixtures/examples.ts`: the owner's traced defence, and a drive and a back-foot defence built from it),
filmed 36 ways (three camera positions, 30, 60 and 120 fps, ball and bat marked or not) with twelve lots of tracking
noise each, a drive was accepted as a front-foot defence in 9 of 432 clips. Standing rule 1 allows none.

| Filmed | Accepted before | Now | Why it passed |
|---|---|---|---|
| Side-on, 30 fps, ball marked, bat not | 6 of 12 | 0 | The ball's speed off the bat was not read under 60 fps. It is now, at any rate |
| Bowler's end, 30 fps, neither marked | 1 of 12 | 0 | The hands' speed can't be read from there. If the hands are still up 0.7 s after their lowest point, the bar is 0.9 (was 0.8) |
| Behind, 30 and 60 fps, neither marked | 2 of 24 | 0 | Contact was guessed from the head alone, half a second early, in the stance. No downswing seen: not confirmed from the body |

Kept: the same batter's front-foot defence is accepted 288 of 288 from the side and the bowler's end, the back-foot
defence 144 of 144 from the side (`tests/real-movement.test.ts`, which fails on 0.9.1). The slice report is the same
before and after, no golden verdict or reason changes, and the three real tracks answer as before.
What it costs: filmed from behind with nothing marked, a defence whose downswing isn't seen is no longer confirmed
(it was, by luck, in about 1 of 12).

Not checked: a real clip of a drive. None was available.

## Engine 0.9.3 (2026-12-26): whole films through the app, and what they found

28 drawn films (a lifelike batter playing the movements above and six other shots, from the side, the leg side, either end, both hands,
30 fps, nothing marked) were uploaded to the real app in a browser and each report marked against the known answer.

| | Right | Can't tell | Wrong | Defences confirmed |
|---|---|---|---|---|
| 0.9.2 | 18 | 10 | 0 | 2 of 12 |
| 0.9.3 | 20 | 8 | 0 | 4 of 12 |

Two faults of the app's own, fixed:

- **A camera cut that wasn't there** (6 of the 28). A frame or two misread, or feet the tracker stopped being sure of, changed the size of the
  tracked body, and everything after it was thrown away. A cut now has to last: the six frames before against the
  six after, on the joints both sides saw (`cutsIn`, `src/lib/capture/segments.ts`).
- **Leaning over the ball read as turning round.** From the side, the shoulders' turn was read from how close together they look. Leaning brings
  them together too (in the owner's own traced clip the gap halves by contact, 0.21 to 0.11 of height), so a defence scored like a pull
  (0.75 to 0.89 against 0.84 to 1.0). The 3D estimate says 11 to 39 degrees for the defences and 50 to 61 for the pulls. The reading is now
  the smaller of the two. No band or limit changed.

The slice report, the 156 golden verdicts and reasons, the population and the three real tracks are the same as in 0.9.2.
The eight still not confirmed are filmed from an end or from the leg side, where the tracker loses the legs of a drawn batter; whether it does
with a real one can only be seen on real clips, so nothing was changed for them. The films are drawings: they show the path from a file to
the answer holds on to a known answer, not that Aline is right about real batters.

## Engine 0.9.4 (2026-12-26): "your front foot landed late", when it hadn't

The films' true joints were put through the same analysis as the tracked ones, to check what the batter is told and not only the shot's name.
In 8 of the 11 confirmed front-foot defences filmed from the side (both hands, 30 and 60 fps, a phone held upright, hand-held, 25 degrees
off, a second person in view) the front foot was read as landing 0.2 to 0.5 s after it did, and in all 8 that became the one thing to fix.

- **Cause**: once the foot is down the tracker still misreads it for a frame, or takes one leg for the other. The landing was the end of the
  foot's *last* fast movement, so a one-frame leap counted as the foot still travelling, and the line was then read at that frame.
- **Now**: timing is read from each part's path, the middle of the frames within 100 ms (`withoutMisreads`); a joint over a tenth of a stature
  off its path is read from the path (`reader`), other frames exactly as before; legs changed over for a frame or two are put right once, for
  every measure (`legsSorted`, `scene.ts`).
- **Measured**: landing within 0.04 s of the truth in all of them. `tests/real-movement.test.ts` puts both faults in and fails on 0.9.3 by 0.3 s.
- No verdict or reason changes in the 156 golden cases (37 change in their timing numbers) or on the three real tracks. One known break
  fewer in the slice report (half frame rate 43 to 44 of 50); none new.

How it was filmed, tried on the same defence: upright either way, hand-held, far away, 25 degrees off, two balls, someone else in view,
60 fps, a short step (told to take a bigger one): all right. A small, heavily compressed film and a head tipped well back: can't tell.
Not checked: real clips.

## Engine 0.9.5 (2027-01-02): real footage, and two wrong answers it found

71 clips of real batters found online, each with a known shot, uploaded to the real app in a browser (sources and how to run them: the
`real-media-eval` skill; none is in the repository):

| | Clips | Answered before | Wrong before | Wrong now |
|---|---|---|---|---|
| A coach's film from 2005: whole body, still camera, bat swung without a bowler | 13 | 4 | 1 | 0 |
| Match clips from a TV camera: a batter far away, the camera zooming in | 58 | 2 | 1 | 0 |

- **A cover drive confirmed as a front-foot defence** (the coach's film). Contact was guessed 0.8 s too early, as the head went down, and everything
  read "after contact" came before the swing. The hands then rose by a third of his height and stayed there. That check existed only for clips
  from either end; it now reads from every camera position, and hands more than 0.25 of height above their lowest point 0.7 s later are never
  confirmed from the body alone (`ffd.accept_body.max_hands_high`). Every accepted defence reads at most 0.13.
- **A front-foot defence called a drive** (a match clip that cut away 0.3 s after contact). The two shots are the same movement until the ball is met.
  With nothing seen of the hands, bat or ball afterwards, a drive is no longer named: "Aline couldn't see what your hands did after the ball".
- **"Move the camera back" to a batter already tiny** in the picture. Moving back is now said only when part of the body is outside the picture;
  a small batter is told to film closer (`whyUnseen`, `quality.ts`, `tests/capture-advice.test.ts`). Whether a recording is accepted never changes with it.
- "The video is too jumpy" was given as a reason for any clip under 60 frames a second, an ordinary phone video included. Now only under 15; slow motion stays a tip.

The 156 golden verdicts and reasons, the slice report and the three real tracks are the same as in 0.9.4; `tests/real-movement.test.ts` holds both fixes.
What this footage can't show: how often Aline is right on a phone clip. TV clips are mostly refused, and the coach is one batter swinging without a ball.

## Engine 0.9.6 (2027-01-02): more real defences told, and a cut that had passed

38 drawn films of known shots (front-foot and back-foot defence, drive, cut, pull; both hands; from the side, the leg side, the bowler's end and a phone
held upright) uploaded to the real app in a browser, nothing marked, before and after:

| | Before | Now |
|---|---|---|
| Defences confirmed, of 18 | 6 | 7 |
| A defence called another shot | 3 | 0 |
| Another shot passed as a defence, of 20 | **1** | 0 |

- **A cut passed as a back-foot defence** (from the side). Its front foot stays well out in front, which was taken for a fault of a back-foot defence. Without the
  ball that is now allowed only up to 0.30 of height and with the hands stopped dead (`bfd.formula.max_left_out`, `max_follow_left_out`). The coach's filmed back-foot defence, 0.26, still passes.
- **The front-foot defence by its definition**, from the side (`byDefinition`, `analyze.ts`; `ffd.definition.*`): a long stride, the head down into it, the hands stopped dead and low.
  It is read where the body came to rest, so a wrong guess of the ball's moment no longer loses it. It settles only a shot already read as most like one. None of about 2,000 generated
  drives, cuts, pulls and back-foot defences, with the hands early or late and the clip cut short, passes as one.
- **Called another shot, wrongly**: a back-foot defence with one part hidden, or only the shoulders' turn against it (the pose estimate misreads that by 30 degrees and more), is now "can't tell" (`fits`).
- **A leg hiding the other**: a rest broken for under 0.25 s with the feet where they were is one rest (`bfd.formula.max_misread_s`, `same_place`), and a foot that leaps away for a frame is read from its path.
- **Camera cuts that weren't there**, again: legs misread while the head and neck stay where they were are not a cut (`segments.ts`).

Tried and left out: reading the shot a second time at the set position, by the old rules. One more film confirmed, but 6 of 48 drives with early hands passed.

The slice report and its known breaks are no worse, the population and the three real tracks answer as before. Still "can't tell": most films from the bowler's end and the leg side, where
the tracker loses the legs or the hands. Marking the ball and bat settles those. **Not checked: real phone clips, or a real left-hander**; the films are drawings. Its row is in the database.

## Engine 0.9.7 (2027-01-02): club players in the nets, and the walk back after the shot

57 clips from a research set of online videos (UCF101, cricket shot; 320×240, 25 pictures a second, the batter about 100 pixels tall), played in the real app in a browser with nothing
marked. Each shot was named by eye first: 10 defences, 36 other shots, 11 that couldn't be told.

| | 0.9.6 | 0.9.7 |
|---|---|---|
| Another shot passed as a defence, of 36 | **1** | 0 |
| A defence given another shot's name, of 10 | 2 | 0 |
| Defences confirmed, of 10 | 0 | 0 |

- **The walk back read as the shot.** A sweep passed as a back-foot defence, and a front-foot defence was named one: the stroke chosen was the batter getting back to the crease. A stride of 0.4 of
  height or more in the 1.5 s before the stance now means the shot was over (`bfd.formula.max_stride_before`, `recovery_s`; at most 0.32 before any real back-foot defence here), and without the
  ball the hands must be seen for most of the time after it before they are said to have stopped (`bfd.formula.min_hands_seen`).
- **A defence called a drive.** Hands seen to stop at the ball and stay low are not a drive's, so it is no longer named one: "can't tell".
- **"The video doesn't show the whole shot"** was said of 8 whole clips. Aline had lost the batter and called it a camera cut. Only a cut seen in the picture is one now (`endsAtCut`);
  otherwise: "Aline lost sight of you during the shot" (`chk_followed`).
- **The coach followed instead of the batter.** Someone throwing in front of the camera is bigger, and when the body model could read nobody the biggest person was taken. Now someone seen whole
  comes before someone who runs off the picture (`rankVerified`, `scan.ts`), and the advice is about the batter.

What it costs: in the generated population 2 of 20 back-foot defences filmed without the ball are no longer confirmed (their hands weren't seen after it), and 5 of 23 half-drives are "can't tell"
instead of named. No saved clip of a real or filmed defence changed its answer, apart from the two above. The slice report and its known breaks are no worse.
Not fixed: these clips are too small for the body model, so most get "film closer". **Not checked: real phone clips.**

## Engine 0.9.8 (2027-01-02): another shot named before its end was seen

107 more online clips nobody had tried here, played in the real app with nothing marked, each named beforehand: 56 from the same research set of club and match clips (UCF101) and 51 from the match
set (24 defences, 27 others). 24 defences, 70 other shots, 13 that couldn't be told.

| | 0.9.7 | 0.9.8 |
|---|---|---|
| Another shot passed as a defence, of 70 | 0 | 0 |
| A defence called another shot, of 24 | **1** | 0 |
| Defences confirmed, of 24 | 0 | 0 |

- **The fault**: a front-foot defence Aline lost sight of just before the ball arrived was "a back-foot shot, not a front-foot defence". The rule that nothing is said until the hands are seen after the ball
  (0.9.5) covered only a drive, and trusted a guessed contact, which comes too early in a clip that stops there. Generated defences stopped around contact (about 100 of them, each in four places)
  were called another shot 111 times.
- **Now** a drive, or a shot with no firm name, is another shot only when the recording goes on for half a second after a guessed contact (`stroke.min_seen_after_s`; whole recordings of other shots have
  0.9 s or more). A pull or a sweep shows itself earlier and is still named. 111 became 3.
- Of the 457 saved tracks of real and filmed shots, three clips answer differently: that one, a filmed front-foot defence that had been called a drive, and a match hit now "can't tell" and not "a different shot".
  The slice report and its known breaks are no worse.

Why no defence was confirmed: the match camera is far away, zooms during the shot and cuts away within a second of it. 7 were refused as too small, 11 had the batter lost or the clip cut, 6 couldn't be told.
**Not checked: real phone clips.**

## Engine 0.9.9 (2027-01-02): a step with no shot had passed

The owner opened the tested clips and questioned one. Looking again at the coach's film, two labels of ours were wrong:

- `bfd_step` (29:36) was "a back-foot defence, confirmed". He steps back and across while talking, the bat held still, and plays no shot: **a false acceptance**, since 0.9.5.
- `ffd_straight` (15:43) was "a front-foot defence, confirmed". The bat stops by the pad, then from the same step he goes on into a drive. It can't be told and is out of the count.

So of the 60 real defences online, **one** has been confirmed (`defense_0014`), not three; and "no other shot passed" in the sections above was not true of that film.

- **Cause**: nothing asked whether the bat was swung. Hands that never move look like hands that stopped at the ball. Generated front-foot defences with the hands held in place were confirmed 12 of 12 times.
- **Now**: confirmed from the body alone, a hand must have been seen coming down against the hips in the second before the ball (`handsDownSpeed`, `analyze.ts`; `stroke.min_hands_down`, 0.25 of height a second).
  Real and filmed defences read 0.38 and more, that clip 0.15. Otherwise: "Aline didn't see a shot being played".
- Of the saved tracks of real and filmed shots and 400 generated ones, only that clip answers differently. `tests/real-movement.test.ts` holds it and fails on 0.9.8.

Not changed: a clip with several swings is judged on the stroke found, so a drill that blocks and then drives reads as the block. **Not checked: real phone clips.**

## Films of the lifelike batter (2026-12-27)

Six of the films drawn again with the new figure (docs/15) and uploaded to the real app: 3 right, 3 can't tell, none wrong. Confirmed: a
left-hander's front-foot defence from the side. Not named as defences: the drive from the side and from the end. Can't tell: a front-foot
defence from the side and from the end, a back-foot one from the side. In the side-on one contact was placed about 0.2 s before the ball, with
the head still going forward: with nothing marked, Contact is found from the body alone, the weak spot named above. Nothing was changed
for it: it needs labelled real clips. The other 22 films were not drawn again.

## The population's hands (kept as they are)

The generated population marks a wrist on the bat's handle; a tracker marks it a hand's length behind. Given a real
hold (2026-11-20) front-foot acceptance on it fell from at least 95% to 92% and one generated defence was called another shot. That is a
question about real footage, for labelled clips: the benchmark was not changed to suit.

## Next

1. Label 20–30 real clips from at least 3 athletes (`scripts/eval/dataset/README.md`). Nothing
   below can be decided without them.
2. A candidate detector behind `eventDetector`, Contact first (the body-only set position), then
   the foot markers: windows in ms, sustained movement instead of one frame, a stance baseline
   from a detected still interval, every limit in the registry, Contact and Follow never on one
   frame without a reason. Accepted only by the gate; acceptance thresholds untouched.
3. Move normalisation to ingestion (even grid, slow-motion detection, media-time mapping), then
   the report's sections onto the contract.
