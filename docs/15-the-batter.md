# 15 · The batter: one figure on every screen

2026-12-27. Replaces the first motion system, the page on hands and the bat, the kit figure built from simple
shapes, and the line-art tracings (all in the history before this date). The owner, of those: "We are in 2026 and yet it
feels like outdated 2000 models of illustration", "It all looks feminine inclined men with wrong features", "Why
are they in his pockets and why no hair?", "Hands are distorted. They don't look aligned based on body movement".

## What he is

A real human body in cricket kit, drawn in 3D: a grown player, a teenager or a child, by the age group of whoever he is
drawn for. The body, skin and clothes start from MakeHuman's own library (CC0); the helmet, grille, pads, gloves, guard
and bat are Aline's. Three files of about 550 KB, fetched only when a screen is about to draw him.

| Piece | Where |
|---|---|
| Making the three bodies | `scripts/batter/build.py` (`mh.py`, `people.py`, `kit.py`, `gloves.py`, `paint.py`, `shade.py`) → `public/art/batter/*.bin`, named in `src/lib/batter-files.ts` |
| Drawing him | `src/components/model/batter-scene.ts`; on a page `batter-view.tsx`; in a report's pictures `components/report/batter-painter.ts` |
| Putting the body in a pose | `src/lib/batter-rig.ts` (which way every bone lies), `batter-build.ts` (his own bone lengths, always), `batter-stand.ts` (where a filmed batter really stood), `batter-track.ts` (a clip's tracks as his movement) |
| How two hands hold a bat | `src/engine/hold.ts`: hands fixed on the handle, forearms carrying them, elbows where that puts them, nothing past what a wrist or forearm can do |
| The maths they share | `src/engine/rig.ts` |
| The owner's filmed front-foot defence | `scripts/motion/filmed/` (joints only, no picture), fitted by `src/lib/motion/fit.ts` into `src/lib/motion/filmed.json` |
| The examples ("Try this", the samples): front-foot and back-foot defence, drive | `node scripts/motion/examples.mjs` → `src/engine/fixtures/examples.json`: the owner's own movement, with where the feet, hips and hands go authored |
| Landing and Home | `components/common/batter-shot.tsx`, from pictures drawn beforehand (`scripts/batter/stills.mjs`, `reel.ts` → `public/art/batter/`, `src/lib/motion/shot-pictures.json`; read by `src/lib/motion/reel.ts`; `tests/reel.test.ts` fails if the batter or the shot changes and they weren't drawn again) |
| Shots in motion | `/models/motion`, `components/model/motion-inspector.tsx` |

None of it is read by the analysis (`tests/hold.test.ts`, `tests/rig.test.ts`).

## Held to, by tests

- Every bone and the bat keep one length on every frame; no wrist, forearm, elbow or knee past what one can do.
- Both hands on the handle all the way through; a foot that is down stays where it is; no jumps; the ball meets the
  middle of the blade clear of the pad (`tests/examples.test.ts`).
- The home batter's bat lies where the clip's own outline has it (`tests/hold.test.ts`).
- In a report he stands where the picture had the batter (`tests/batter-track.test.ts`): from the side a joint is
  typically 1 to 6 cm from the true one, from behind as much as 10 to 15 cm.

- The bat's face (2026-12-27, the owner: "Opening the face of bat even before attempting to shot. It's incorrect"): one
  camera can't see which way it looks, so it is held as straight as the wrists allow (`restFace`, `STRAIGHT`). Before, an
  old guess kept with the clip as if it had been seen, and the wrists' own ease, had it open all the way.

| How far the face looks to the off side, filmed shot | Before | Now |
|---|---|---|
| Stance | 45 degrees | 18 |
| Top of the backlift | 40, and facing the bowler | about 36, facing the ground behind him |
| On the way down, at most | 56 (70 in the example) | about 36 at its start, 15 by the pads |
| Contact | 27 | 2 |

  At the top the clip itself shows the blade partly turned to the camera, by its width about 35 degrees.
  `tests/hold.test.ts` holds all four shots to it. A movement is also followed from two moments, not one, and the nearer
  kept: an elbow taken up the wrong way round at contact used to stay so all through (the back-foot example's was).

- Straightening the bat first took the hands up to 9 cm from where the clip has them, and their travel down by a third; the two-phone
  test in CI caught it. The wrists now count for more (`Trust.wrists`), on average within 6 to 7 cm; the rest is what a straight
  bat asks of the bottom hand. That test's clips now have sound, as real ones do: a defence this compact, under a trembling
  tracker, reads 0.92 to 0.96 by movement alone against a limit of 0.95, which was not changed.

## What he costs a page

**Landing and Home, since 2027-01-02.** Live 3D made a first visit feel broken (4.5 s standing still, a jump, a stutter, a jump back), so these two play
pictures of him instead, only a few unpacked at a time (46 pictures at first, 380 to 510 KB). Measured on the landing (phone width, processor slowed four times, 1.2 MB a second):

| | Before | Now |
|---|---|---|
| He is there | 0.6 s | 0.4 s, with the first words |
| The shot starts | 4.6 s, with a jump | 1.5 s, from the picture already showing |
| The page held up, longest | 0.49 s, then 0.12 s for every picture | 0.12 s as it loads, none while he moves |

With `TIMING=1` (no slow connection), since the even pace: blocking 0.09 s on the landing and 0.05 s on Home, 1.4 MB each (1.0 before it), first words in 0.18 s.

**An even pace, later the same day** (the owner: "there is a lag in illustration flow"). Those 46 were placed by how far he had moved, so where he is slow they came 3 to 10 a
second and jerked. Now 93: 30 a second, 60 where the bat is quick, 15 while nothing moves enough to see (`scripts/batter/reel.ts`; `tests/reel.test.ts` holds the gaps). The file grew to
700 to 940 KB, so he starts once the rest will arrive in time (`canStart`, `src/lib/motion/reel.ts`), and waits rather than jumps if the connection slows. Same slowed phone, landing: first
movement 2.0 → 1.1 s, longest gap between pictures 0.30 → 0.11 s (the first), under 0.07 after.

The table below is from before that; the sample report still draws him live.

`TIMING=1 npm run check:pages` (phone width, processor slowed four times, 2026-12-27). The page's first words don't wait for
him; he is prepared after them.

| Page | Largest words shown | Blocking | Downloaded |
|---|---|---|---|
| Landing | 0.14 s | 0.5 s | 432 → 1,101 KB |
| Home | 0.12 s | 0.7 s | 631 → 1,226 KB |
| A sample report | 0.18 s | 0.2 s | 855 KB |

The blocking time was 0.04 to 0.11 s on the landing and 0.4 to 0.47 s on Home without him. The test machine has no graphics
chip, so its processor does that work too: a trace put most of it in waiting for the drawing. His textures and shape are handed over with a first
drawing nobody sees, so the page goes on meanwhile (`drawn`, `batter-scene.ts`): before that, a report's first picture of him held it for 1.6 s, now 0.05 s. A phone has the chip; how long
one takes was not measured. A phone that saves data or has little memory keeps the still, and one that draws too slowly goes back to it.

## Left-handed (2027-01-02)

Landing and Home show a right-hander until someone says otherwise: a small Right / Left switch in the corner of the picture, or the hand in their Profile. The left-hander is drawn from
his own sides (right foot and shoulder in front, right hand on top), not a picture turned over; the movement is the owner's, and the page says "Drawn left-handed". The choice changes the
picture only, never the profile (`shownHand`, `askHand` in `src/lib/store.ts`; set before the first paint in `layout.tsx`).

## Set beside a real player (2027-01-02)

Against stills and tracked joints of the coach's 2005 film (docs/12), at contact:

| | Like the coach | Not the same |
|---|---|---|
| Front-foot defence | Head over the front knee; front knee about 122 degrees; body leaning about 32; front elbow high and bent; bat within 5 degrees of upright from the front | A longer step: 55% of his height, the coach's slow walk-through about 25, the owner's own clip 50 |
| Back-foot defence | Tall, side-on, feet together, front elbow high | The coach lifts hands and elbow higher, to show it; international batters' hands are at belt height, as drawn |

Nothing was changed for it. What he lacks beside a real person: a face that can be seen, cloth that moves, and the small adjustments of a player watching a real ball.

## Limits, said plainly

- One camera sees where a hand is, not how near: depth, and which way the bat's face turns, are worked out, not seen.
- The back-foot defence and the drive are the owner's movement with the feet, hips and hands moved to where the shot
  is coached. They are illustrations, not recordings, and no coach has reviewed them.
- Drawn for a left-hander he is built from their own sides by role, never a mirrored picture; there is no
  left-handed clip to check it against.
- In the shot editor, a bat dragged more than about 30 degrees round may make the elbows change over at once.
- The tools that traced the clip are no longer kept (they needed the clip and its outlines); what they made is in
  `scripts/motion/filmed/`, and they are in the history.
- Not verified: a real phone's speed or touch.
