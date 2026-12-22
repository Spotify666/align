# 16 · Hands on the bat: the illustrations and the demonstrations

Asked for on 2026-11-20: the hands, wrists, elbows and bat of the right-handed front-foot defence
should move together convincingly through the whole shot, in the sample's evidence viewer, on the
landing page and in the shot-model editor. Pictures before and after: `docs/hands/`.

## What was wrong, and why

**The sample (`/sample/valid_ffd`, Evidence, Tracked).** At frame 85 a marker hung under the grip,
and by contact the wrists were back beside the handle. The viewer draws the tracks as given, so the
cause was the data. The generator (`src/engine/fixtures/generate.ts`) put both wrist marks on the
bat line wherever the script put the hands, then fitted each elbow afterwards with a two-bone solve
that silently clamped. Where the scripted grip was too close to the shoulder the arm folded shut;
where it was too far, the forearm stretched. Measured on the generator's own truth for the sample
(`node scripts/motion/grip.mjs valid_ffd`):

| | Before | After |
|---|---|---|
| A hand's distance from its grip, top / bottom (cm off a hand's length) | 8.8 / 6.4 (no hand: the wrist on the handle) | 0 / 0 |
| An arm bone changing length over the shot | 13.3 cm (a forearm 33-51% too long after contact) | 0 |
| Rear elbow at the top of the backlift | 164° (folded shut: its marker under the grip) | 125° |
| Blade's clearance from the front pad | 1.1 cm inside it | 2.4 cm clear |
| Elbow flips, hands swapped | 1, 0 | 0, 0 |

The script also had the lead elbow pointing down at contact (a defence's front elbow is high), the
ball meeting the bat inside the front pad, and the hands pushing on after contact past the rear
arm's reach.

**The landing's traced batter.** Its stops jumped from Stride (traced frame 18, the bat still up) to
Contact (frame 32, the blade lowered and swung back along the pad, the hands over the torso): the
downswing between had no stop, and the contact still was the frame where the grip reads least.

**The landing's contact card** (the engine's measured example) drew the bat and no arms or hands.

**The editor.** Dragging the bat's toe round in the Front and 3D views of a back-foot model could
cross the forearms (the bottom hand's wrist above the top hand's on the handle: 3 and 12 of 121
positions) or put the blade through a leg (3 of 121).

## What changed

- **The generator** (`grip: "rigid"` on a script): one rigid bat with two grip points (the top
  hand's at the handle mark, the bottom hand's the rig's spacing below), each wrist a hand's length
  behind its grip, each arm of fixed length reaching it with the rig's own solve (`armToGrip`,
  `src/engine/rig.ts`), its elbow keeping its bend direction from frame to frame. A grip just beyond
  reach brings the shoulder forward on the chest by at most 5 cm, never a stretched bone. `onFrame`
  hands out each frame's truth for checking (`src/engine/fixtures/grip-report.ts`).
- **The front-foot script** (`ffdScript({ hold: true })`): the top of the backlift back and out
  from the striding body, the lead elbow coming up and forward as the bat comes down, a short
  follow-through at contact height within the rear arm's reach, and the ball's line a little
  outside the front pad, so the blade meets it clear of the pad and it goes back from there.
  Used by the sample, its siblings, the baseline deliveries and the 3D session (the landing card).
- **Evidence viewer**: each hand drawn from the wrist to its nearest point on the tracked handle
  (`handOnBat`, `src/lib/viz.ts`), only when both were tracked and the wrist is within a hand and a
  half; dotted when either is unsure (an occluded grip); never drawn on the blade or from a wrist
  that isn't holding the bat. It joins two measured things and adds no landmark: real clips are
  graded on their measured landmarks exactly as before.
- **Landing batter**: six phases (stance, backlift, stride, downswing, contact, follow-through)
  with the frame each begins on, and a stop in each after the stance; contact is held on traced
  frame 25, the blade upright beside the pad with the hands clear of the torso
  (`scripts/trace/still.py`, `src/lib/traced-batter.ts`).
- **Contact card**: both arms to their hands on the handle, the lead arm and hands in the text
  colour, the rear arm and the bat quieter.
- **Editor** (`dragHandle`): an edit that would cross the forearms or put the blade through a leg is
  refused, the last pose the batter can hold staying (`heldNaturally`); a saved model already
  outside that can still be moved back.

## What did not change, and why

The engine's validation population, its metamorphic suite and the drive, half-drive, cut and pull
scripts keep their old arms, byte-identical (156 golden cases: status and reason identical; only
the 26 demonstration fixtures' stored numbers change). Applied to the population, the same rigid
grip lowered front-foot acceptance from at least 95% to 92% and called one generated defence a
different shot: the engine was judged against wrist marks on the handle, where a pose tracker
puts the wrist a hand's length behind. That is a finding about real footage, not something to tune
here: changing the benchmark or a detector needs labelled real clips (CLAUDE.md, docs/12).

## Checked (2026-11-20/21)

- `tests/fixture-grip.test.ts` (50 checks: every demonstration, both batting sides; the population
  unchanged), `tests/editor-bat.test.ts` (the toe right round in Side, Front and 3D at every moment
  of both shots; each hand dragged past its reach six ways), `tests/hand-on-bat.test.ts`.
- In Chromium at phone width: the sample's frames 80-106 and the follow-through to 180; the
  landing's five stops and its card (motion and reduced motion); the editor, a right-handed and a
  left-handed front-foot model and a right-handed back-foot model, the toe dragged by pointer round
  Side, Front and 3D, saved and reloaded with the bat kept; no page errors.
- `npm run lint`, `typecheck`, 746 tests, `build`, `check:pages`.

## Not done or not verified

- (Corrected 2026-12-22) This page said the landing's tracing and the home batter's take don't match.
  They do: same clip, same frames; the two files count the batter's height differently (crouched in
  the picture, standing in the take: 1.10). The hold below is solved from both.
- Other shots' scripts (drive, pull, cut) put the hands up to 69 cm beyond a rigid arm's reach;
  they were not rewritten.
- The bat's face (roll) is still never shown as measured. A real phone's touch drag, Safari.

## Fingers round the handle (2026-11-28)

The owner: "See fingers on wrist give a different feel of the hold. I guess that's what you are
missing, focus on that." Each gloved hand was a cuff, a palm and one round fist on the handle:
nothing showed it holding. Now (`fingersRound` in `src/lib/mannequin.ts`) four fingers lie side by
side along the handle, little finger toward the top for both hands, each in three segments curling
from the knuckles behind the handle round its far side (250 to 285 degrees); the thumb comes round
the other way onto them. The two hands are mirror images, so both wrap the same way round the
handle. They are drawn on the grip anchor the arm reaches, so they turn with the bat.
`tests/mannequin.test.ts` holds every finger joint just off the handle's surface, within the hand's
width of its grip. Drawing only: no measure, fit or analysis reads it.

Tried the same day and not kept: holding the hand's line at a set angle to the handle in the
motion fit. With the owner's clip it bent the wrists up to 166 degrees and flipped palms in the
held-out shots (drive 1 to 12), so the tracked forearms and the bat's direction can't both hold with
it. The clip has no hand points (the pose model gives a wrist only); a hand tracker on the clip would
give how the hands really turned. Needs the clip file.

## Gloves as a batter wears them (2026-11-28)

The owner sent a photo of a batter's hands on the handle beside the mannequin: "See the difference
is a lot here." The photo (broadcast, not kept in the repo) showed big padded gloves touching each
other on the handle, each carrying on from its forearm, the fingers as thick rolls side by side
along the handle. The mannequin had thin rings on a narrow palm and a gap between the hands. Now:
the back of each glove is a padded mitt from the wrist to the knuckles, as broad along the handle
as its fingers; the fingers are rolls about 3 cm across that fill the hand's grip, so the two gloves
touch (`GRIP.top + GRIP.bottom` apart); the thumb is thicker. Drawing only.

## The hold, as approved (2026-11-28)

Read back to the owner and approved ("Yeah") before any change: the top hand firm with its wrist
straight, the glove carrying on the forearm's line and the handle across its fingers; the bottom
hand loose behind the handle, held in the fingers; the hands together at the top of the handle; the
bat hanging from the hands, forearms, gloves and bat moving as one.

- Motion fit (`HOLD` in `src/engine/rig.ts`, `armToGrip`'s `maxBendDeg`): the top wrist bends at
  most 6 degrees (was 25). The bottom wrist keeps 25: letting it give 40 only straightened the
  bottom arm (contact 132 to 136 degrees, 146 at 60), the fault the owner raised earlier.
- Gloves (`src/lib/mannequin.ts`): the bottom hand's fingers close only part way round the handle
  (150 to 185 degrees against the top hand's 225 to 255).
- Measured (`node scripts/motion/report.mjs`): generated takes within 0.1 cm of before against
  their truth; the real take's elbows at contact front 107, back 132 degrees (the straight top
  wrist folds the front elbow; it was 118), so the earlier "within 20 degrees of each other" test
  now asks that neither arm goes straight (both under 140). `tests/motion-fit.test.ts` holds the
  top wrist within `HOLD.top` on the real take and two generated ones.

## Each glove by its role, and what the clip can't give (2026-11-28)

Read back and approved: the top hand's back and the arm guard toward the bowler, fingers round the
front curling back, the thumb round the batter's side, the V down the back of the handle; the
bottom hand turned the other way, palm toward the bowler, holding lightly; top elbow high, bottom
tucked; the same for a left-hander by role, never mirrored.

- Built (drawing, `src/lib/mannequin.ts`): each glove's back faces by its role from the bat's face
  (top: toward the face's side; bottom: away), so the two face opposite ways round the handle; the
  fingers curl from the knuckles round the side away from the wrist; a guard on the top forearm's
  outside shows its turn. Worked out from the bat, not the batting side, so a left-hander's own model
  gets its own hold. The editor (`placeBat`) now keeps the top wrist straight too (`HOLD`).
- Tried and not kept: turning each hand round the handle by role inside the motion fit
  (`node scripts/motion/report.mjs`). With the elbows where the tracker saw them, wrists bent up to
  177 degrees and palms flipped (up to 8 a take); letting the elbow follow the hand instead still bent
  them up to 158 degrees and moved the body up to 38 cm off the clip. The reason: from one camera the
  clip's depth is an estimate that puts the hands about level with the body, not out in front of it,
  and no proper grip fits that. Needs the clip itself (a hand tracker, and a second camera or a
  better depth) to show how the owner's hands really turned.

## The hold, solved from the clip (2026-12-22)

The owner: "The motion of the illustrations near the hands, wrist along with bat dynamics still seem
off", then "See the forearm angle twist still doesn't align well. You can check for the right forearm
which still has the discrepancy". Pictures before and after: `docs/hands/*-2026-12-22.jpg`.

**Found**

| # | What | How far off |
|---|---|---|
| 1 | The right (bottom) forearm was turned from its elbow the way no arm goes, on the home batter from the stride to contact and in the editor | 140 to 175 degrees; an arm turns about 85 |
| 2 | The bat was put at the wrists, not in the hands; both gloves could flip right round the handle in one step | a hand's length; 177 degrees |
| 3 | The bat's face never turned; the blade passed behind the arm and the pad | always edge-on or flat |
| 4 | The home bat was off the clip, its speed came in steps and its peak was flattened | toe 6 cm (11 at worst); 695 against about 935 degrees a second |
| 5 | Contact on two different frames (home 61, landing 57) | 4 frames |
| 6 | The editor's back-foot contact had a front arm half its length, the elbow under the chin (the tracker lost it) | half an arm |
| 7 | In the editor, elbows flipped or jumped as the bat's toe was dragged | up to 42 cm |
| 8 | The landing's bat was a box floating by the pad, both hands one blob, no forearms; its card's bat jumped between frames while the arms glided | |
| 9 | The report's 3D view had a plank for a bat, no handle, the gloves beside it | |
| 10 | The home batter's bat was cut off at the left edge of the picture in the stance | |

**Now**

- `scripts/trace/hold.py` reads the tracing itself (the bat's edges, toe, how wide the blade looks, the
  hands' outlines) and solves every frame together for one hold: arms of one length, hands fixed on
  the handle, wrists and forearms within what an arm can do, the bat in front where the clip shows it
  in front, smooth in time. Out: `public/art/motion-ffd-hold.json`. Against the tracing: the bat's toe
  1.1 cm off on average (7.1 at worst), its angle 0.3 degrees; the right forearm never past 95 degrees,
  between frames too (`tests/hold.test.ts`).
- The rig knows an arm's range (`ARM_RANGE`, `armTurn`, `armStrain`, `naturalArm` in
  `src/engine/rig.ts`): the editor puts the bat in the hands and finds the nearest arm that can hold
  it there, refuses what no arm can (`heldNaturally`), and turns the blade with the hands.
- Starting poses (`src/lib/pose-starters.ts`): the back-foot arms have the batter's own lengths, the
  lost elbow taken from the bowler's-end clip; both shots bring a near-straight bat to the ball.
- The landing's bat, gloves and forearms are drawn from the same hold over the tracing
  (`scripts/trace/hand-steps.ts`, `hands.mjs`), and the caption says so. The report's 3D bat has a handle and a
  blade, a glove on the handle wherever its wrist is near enough to be holding it.

**What is seen and what is worked out.** Seen: where the arms, hands and bat are in the side-on
picture. Worked out: depth, which way the face turns between the two ends of the swing, the forearm's
turn. How far the bat leans across is the weakest: the solve reads about 40 degrees at contact from how
short the bat looks, where a twentieth less length is twenty degrees of lean. The home batter, seen
only from the side, keeps the solve; the editor's starting poses bring the bat to about 20 degrees
(`LEAN`), because a model of a right shot starts from a straight bat.

**Not done, not verified**

- Generated takes in the inspector (`/models/motion`) still turn a forearm past its range (their own
  movement does); only the real take and the editor are held to it.
- Dragging the bat's toe right round from the side on the back-foot contact refuses about a quarter of
  positions, because no arm could hold them.
- A left-hander's hold is worked out by role, never mirrored; no left-handed clip exists to check it.
- A hand tracker on the clip, a second camera, a coach's eye, a real phone, Safari.
