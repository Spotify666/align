# Aline — working context

Aline (formerly Align; repo and storage keys keep "align") analyses the **front-foot defence (FFD)** and, built on top of the
locked FFD build (`lock/ffd-2026-10-10`), the **back-foot defence (BFD)** (@docs/11-back-foot-defence.md), from a phone video
or photo, in the browser (MediaPipe pose on device), and coaches the batter toward a perfect one.
Next.js 16 (App Router) · React 19 · TypeScript · Tailwind 4 · Vitest · Supabase · Vercel.

- Production: https://align-lab.vercel.app and https://alynn.vercel.app, auto-deployed from `main`.
- Supabase project: `uwhgahpsivwkvxmbchmk`. Never touch the "Action Lab" project or cricshot.vercel.app.
- What the athlete has asked for, in their words and with status: @docs/context.md. Read it
  first; update it whenever they ask for something new or something ships.

## What the athlete expects (standing rules)

1. **Accuracy before features.** Identification (is this a front-foot defence?) and analysis
   must be right on real footage, or the app must say it can't tell. Never a confident wrong
   answer ("hallucinating"). A real defence must never be called a different shot; no other
   shot may ever be accepted as a defence.
2. **The FFD logic** (see the `ffd-model` skill): head, front shoulder, front knee and front
   foot (toe) in one line, held until contact, the front shoulder leading into the line of the
   ball; the stack is the same whatever the length of the ball. Front foot, front knee and
   front shoulder arrive in sync. Every measure explained, with where its range comes from.
3. **Test on real media before shipping** (see the `real-media-eval` skill): at least 10
   different videos and photos, different resolutions and camera positions; compare with the
   previous build; only then finalise and push.
4. **A complete experience**, not a basic one: the line visual, timing, comparison with other
   profiles (match %), a drill ladder to perfection, saved body dynamics.
5. **Fast, never at the cost of the logic**: every step of an analysis within a minute on a
   phone. Speed comes from not repeating work and using more cores, never from fewer frames,
   smaller models or looser rules; prove it by comparing tracks before and after.
6. **Ship it**: merge after green CI, verify production, then tell the athlete once that it is
   live. Don't make them ask. Keep messages short (they read on an Android phone).
7. **Left-handers are not mirrored right-handers.** Batting side is not hand dominance (most
   left-handed batters bat with their stronger hand on top); never flip a demonstration for a
   left-hander. Name the batter's own sides and the role of each hand instead
   (docs/context.md, 2026-10-21).
8. **Simple first, and right for the age it is for.** A report opens with at most five plain
   sentences a child could follow (`src/engine/summary.ts`) and the camera angle on the right;
   everything else (measures, illustrations, drills) only in its sections, closed until opened
   (Evidence, Training, Comparison, Progress, Technical details). Opening pages: a headline, the
   actions, a few steps; no long copy. **What is drawn and how much is shown follows the age
   group** ("too much dissection… it should be based on age group", 2026-12-25;
   `src/lib/age-view.ts`, docs/13 "Every age"): under 13 the batter, one ring, an arrow and one
   drill, never a number; 13 to 18 (and no age given) the line too; adults every number, a tap
   away. The result never changes with it. Within an age, wording follows the analysis level
   (`readingLevel`; under 13 is always the plainest). Never milliseconds or minus signs on report
   screens (docs/context.md, 2026-11-08). One orange button a screen.

## The quality bar (every session, every task)

Load the `quality-bar` skill before changing anything and again before saying a task is done.
It is the standard the owner asked every later session to hold (2026-11-16), and it is checked
by machine where it can be: `npm run lint && npm run typecheck && npm test && npm run build`,
then `npm run check:pages` (every page, both themes, every section opened, at each age, again with letters
twice the size and on a zoomed page: accessibility, 44 px controls, no sideways scroll, no cut words, no
page errors, links, no long paragraph on arrival). CI runs all of it on every push.
So does `npm run check:account` (accounts and coaching against the account server's own software; needs Docker).
So does `npm run check:browsers`, once for each engine: the same pages at six sizes and every flow in
Chrome's, Safari's and Firefox's. Not in CI: `npm run check:load` and `scripts/db/load.mjs` (1,000
people at once), before shipping a change to what the server or the database is asked.
In short: find the existing pattern and follow it; pure logic with tests that hold it to the
truth; when a check fails, fix the cause, never the check; verify in a real browser and on real
clips where the analysis is touched; write down what was done and what was **not** verified;
commit and push at every working point; ship, verify production, tell the athlete once.

## Working rules

- **Design** (docs/13, the owner's decisions of 2026-11-11): a dark field (#050505), warm white
  text (#F4F1E8) and one orange (#FF6A00) that is the line, the moment being looked at and the
  one primary action, never a surface; a daylight theme for outdoor use and print; Archivo for
  display, Geist for text; the feel of the owner's reference (cricshot, 2026-11-11) in these
  colours: sentence-case headlines, pill buttons, rounded panels (`.panel`), plain numbers; no
  gradients, shadows or glass. Tokens:
  `globals.css` under `:root[data-ui="2"]` (`NEXT_PUBLIC_UI=1` brings the first design back),
  held to AA contrast by `tests/design-tokens.test.ts`. Load the `frontend-design` skill before
  UI work and check the result in a browser with the `webapp-testing` skill (phone viewport,
  both themes, 4× CPU slowdown for performance). A moving canvas must draw nothing off-screen,
  in a hidden tab, once left alone, or under reduced motion, and must show a still first (the
  landing batter, `components/landing/batter-figure.tsx`, is the pattern). A picture says what it
  is on the page (the landing batter: "Traced from a real clip"); a drawing that is not from a
  recording says "Illustration". Only clips the owner may use are traced; never mirrored.

- The BFD runs only when the observation carries `target: "back_foot_defence"`; without it every
  result must stay byte-identical to the FFD build (check with `scripts/eval/verdicts.probe.ts`
  on saved real tracks against a worktree of `lock/ffd-2026-10-10`), with one deliberate
  exception: a clip that shows the back-foot defence's whole definition (`backfoot-formula.ts`) is
  never passed as a front-foot defence; it reads "looks like a back-foot defence" (or is named one
  when the FFD model names no shot) and offers that analysis (docs/11, 2026-11-08). Since engine
  0.9.0 the times of the Trigger and Back-foot markers also differ, by design (they read nothing
  else: `tests/foot-markers.test.ts`, docs/12).
- The BFD is identified by its definition checked on the body from any camera position
  (`backfoot-formula.ts`), never tuned to one clip: check every change on real movement from every
  view (`scripts/eval/ku3d.probe.ts`, `formula.probe.ts`) and on the athlete's real clips.

- Develop on the session's `claude/...` branch; PR to `main`; merge after CI is green (merge API
  needs the full 40-character SHA); never force-push.
- Commit messages end with the session's attribution lines; PR bodies end with the Claude Code
  footer. No model names or identifiers in commits, PRs or code.
- No threshold or detector change on the strength of one clip: `tests/metamorphic.test.ts` must
  pass (its list of known breaks may shrink, never grow), and the slice report before and after
  goes in the change (docs/12).
- Do not commit third-party media (broadcast clips, dataset videos, photos of real players).
  Real-media test sets live outside the repo; only their manifests and tools are committed.
- Do all work in this session (no sub-agents).
- Every threshold, range and weight lives in `src/engine/registry.ts` (or `alignment.ts` for
  the line bands). Changing any of them changes `REGISTRY_HASH`: publish it with
  `node scripts/registry-sql.mjs > supabase/migrations/<ts>_registry_<label>.sql` and apply that
  migration to Supabase, or `tests/gates.test.ts` fails.

## Map

| Area | Where |
|---|---|
| Pipeline (gate → scene → events → classify → status → metrics → plan) | `src/engine/analyze.ts` |
| The line and its timing | `src/engine/alignment.ts` |
| Measures and ranges | `src/engine/registry.ts`, `metrics.ts`, `frontal.ts` (bowler's-end view) |
| Shot identity | `classify.ts`, `features.ts`, `events.ts` (`detectEvents`; old against steady markers: `scripts/eval/foot-markers.probe.ts`) |
| A shot checked without naming it (front-foot analysis, then the back-foot one only when that result points there; never a new rule) | `src/engine/identify.ts`, `tests/identify.test.ts`, `scripts/eval/unchosen.probe.ts`; chooser `components/capture/shot-chooser.tsx` |
| Coaching and drill ladders | `coaching.ts`, `scoring.ts` (`buildPlan`) |
| What a report lists at each analysis level and focus (pure; the analysis never reads them) | `src/engine/present.ts` (`present`, `aline.report-model/1`), `CategorySpec.presentation` in `category.ts`, `tests/present.test.ts` |
| Which measures a set-up gives (camera, media, bat, ball, fps, scale; mirrors the analysis) | `src/engine/availability.ts`, `tests/availability.test.ts`, Science page |
| Measures specified but off (never read by the analysis) | `src/engine/provisional.ts` (wrist and elbow together), `tests/provisional.test.ts` |
| Back-foot defence (measures, ranges, coaching, gate) | `backfoot.ts`, `backfoot-defs.ts`, `backfoot-coaching.ts`, `analyze.ts` (`analyzeBackFoot`), report `back-foot-panel.tsx`, guide `back-foot-guide.tsx` |
| Shot signature, match % and movement similarity (comparability gate, parts of the body, your usual; provenance on every reference) | `signature.ts`, `similarity.ts` (`aline.similarity/1`), `src/lib/compare.ts` (`PROVENANCE`), Supabase `shot_profiles` |
| Coach workspace (squads, review queue, the coach's own view beside Aline's result, assignments, history, export; never writes an analysis) | `components/coach/coach-page.tsx`, `src/lib/coach.ts`, player view `components/coach/coach-feedback.tsx`; a player's report opened by their coach leads back to its answer (`answerHref` in `report-view.tsx`) and shows nothing of the coach's own; Supabase `squads`, `squad_members`, `coach_assessments`, `assignments`, `audit_log`; access rules checked locally with `scripts/db/check-rls.sh`; walked by `tests/e2e/coach.mjs` |
| Accounts, tried for real (the account server's own software in Docker with this repo's rules: sign-in emails, saving, two phones of one person, a coach, a player under 18, leaving, deletion; the live project never touched) | `npm run check:account` (`scripts/checks/account.mjs`, the walk `tests/e2e/account.mjs`); the profile and a shot's name and notes kept the same on every phone `meetProfile`, `meetWords` in `src/lib/cloud.ts`; the account's history in words `src/lib/history-words.ts`; deletion `supabase/functions/account-delete` |
| Reference library (rights on every row, readable only when granted and unexpired; admins write) | `/library` (`components/library/library-page.tsx`), `listLibraryShots` in `src/lib/cloud.ts`; recording a permission (admins) `/library/manage`, `components/library/manage-references.tsx`, `addReference` / `withdrawReference`, Supabase `reference_athletes`, `reference_shots`, `reference_assets`; access rules checked locally with `scripts/db/check-rls.sh` |
| Capture (scan, pick batter, gate, track) | `src/components/capture/capture-flow.tsx` (its stateless helpers: `flow-helpers.ts`), its first screen `check-intro.tsx` and `add-screen.tsx`, what is asked once before the first shot `before-first.tsx`, `src/lib/capture/*` (the pose models load when a picker opens, never on arrival); marking the ball and bat by hand, a tap past what a bat can reach asked for again `mark-evidence.tsx`, `src/lib/capture/check-mark.ts` (`tests/check-mark.test.ts`); lining the phone up before recording (live picture, guides, level; guidance, not a gate) `camera-line-up.tsx`, `src/lib/capture/line-up.ts`; where to stand `pitch-guide.tsx` |
| Parallel model work (workers; must give the page's exact results) | `src/lib/capture/vision.worker.ts`, `vision-pool.ts` |
| Landing (one action, a real batter traced frame by frame from a clip and stopped on four moments, the engine's measured example beside the sample, what is true today) | `src/app/page.tsx`, `src/components/landing/batter-figure.tsx`, `src/lib/traced-batter.ts` (generated), `public/art/front-foot-defence.json`, tracer `scripts/trace/` (`tests/traced-batter.test.ts`), its still `components/common/traced-still.tsx`; the measured line on the Science page `components/science/line-figure.tsx`, `src/lib/hero-geometry.ts`; redesign plan and batches @docs/13-redesign-master-plan.md |
| Brand (mark geometry, flat and 3D logo, icons in today's colours: `tests/brand-icons.test.ts`; their addresses versioned so phones refetch) | `src/components/brand/*`, `scripts/brand-icons.mjs`, `src/lib/icon-version.ts` |
| Server load (per-caller burst limit, same-origin check; long cache only on files that never change: `tests/cache-headers.test.ts`; the Visitors totals kept by a minute job; the sharing rule worked out once a request, not once a row; lists read to the end, past the 1,000-row page) | `src/lib/rate-limit.ts`, `src/app/api/*`, `next.config.ts`, `src/lib/supabase/rows.ts`, `supabase/migrations/20261126000100_visits_overview_cached.sql`, `20261225000200_sharing_rule_once.sql` (`scripts/db/viewable-check.sql`) |
| 1,000 people at once, tried (the site: `npm run check:load`; the database: `scripts/db/load.mjs` on a local Postgres) | `scripts/checks/load.mjs`, `scripts/db/load.mjs`, `scripts/db/load/fill.sql`, `flows.mjs` |
| The same on every browser and device (what this one can do; settings kept even where a browser refuses to; the theme; "this browser can't read video") | `src/lib/device.ts`, `keep.ts`, `theme.ts`, `open-sheet.ts`, `components/common/cant-read.tsx`; tried in three engines by `scripts/checks/browsers.mjs` (`npm run check:browsers`; `webdriver.mjs`, the made-up clip `tests/assets/drawn-defence.mp4`), `tests/store.test.ts` (`tests/helpers/fake-idb.ts`) |
| A wrong address, a page that fails | `src/app/not-found.tsx`, `error.tsx`, `global-error.tsx` |
| Fresh pages after a release (build id, reload when a new one is live, held while busy) | `src/lib/fresh.ts` (`VersionWatch`, `holdUpdates`), `src/app/api/version`, `next.config.ts` |
| Visitor log (tracker, bot filter, public totals page; kept 180 days, then removed by a daily job) | `src/lib/visit.ts`, `visit-shared.ts`, `src/app/api/visit`, `src/components/visitors.tsx`, Supabase `visits`, `visits_overview()`, `supabase/migrations/20261225000300_visits_kept_180_days.sql` (`scripts/db/visits-check.sql`) |
| Report | `src/components/report/*`: `report-view.tsx` (the summary `answer.tsx`, then five rows closed until opened), each row's own file `evidence-section.tsx`, `training-section.tsx`, `compare-panel.tsx` (reads `similarity()`) with `side-by-side.tsx` (three matched moments), `progress-section.tsx`, `technical-section.tsx`; inside them `evidence-viewer.tsx`, `checks.tsx`, `line-panel.tsx`, `back-foot-panel.tsx`, `measure.tsx`, `part.tsx` (a closed row inside a section), `delivery.tsx`, `placement.tsx`, `track.tsx`, `scene-words.tsx`, `written-report.tsx`, `shot-notes.tsx`, `delete-report.tsx`; from this device or an account `local-report.tsx`; plain summary `src/engine/summary.ts`, a value in words `src/lib/measure-words.ts` |
| Who a report is drawn for (under 13, 13 to 18, adults: what is drawn, how much is listed, how it is worded; never the result) | `src/lib/age-view.ts`, `components/report/use-age-view.ts`, docs/13 "Every age", `tests/report-words.test.ts`, `samples.test.ts` |
| The batter as a picture in a report (their clip or kept picture, else a batter in kit posed from their own tracked joints; the line; the one thing to fix ringed) | `src/lib/batter-track.ts`, `components/report/batter-painter.ts`, `shot-picture.tsx`, `shot-stage.ts` (framing), `use-shot-player.ts`; what is ringed `src/lib/shot-mark.ts`; what it should look like `src/lib/textbook.ts`; `tests/batter-track.test.ts`, `moving-picture.test.ts`, `shot-stage.test.ts`, `shot-mark.test.ts`, `textbook.test.ts` |
| A result to send (a picture made on the device: a drawing, never the clip or a name) and the picture a link to the site shows | `components/report/share-result.tsx`, `result-card.ts`, `src/lib/share.ts`, the answer's words `src/lib/answer-words.ts`, `tests/result-card.test.ts`; `src/app/opengraph-image.png`, made by `scripts/share-card.mjs` |
| A report on paper (one page for a child, two, or three for an adult) | `print-report.tsx`, `local-print.tsx`, `/report/[id]/print`, `/sample/[key]/print`; what each page says `src/lib/report-paper.ts`, the PDF `src/lib/pdf.ts` (`tests/pdf.test.ts`) |
| Your shots, and change over time (their names and one-line results; each measure's trend against the batter's usual; ticks for a child) | `components/sessions/sessions-page.tsx`, `shot-thumb.tsx`, `components/progress/progress-page.tsx`, `trend-chart.tsx`, `ticks.tsx`, `src/lib/shot-words.ts`, `usual.ts`, `trends.ts`, `demo-trends.ts`, samples' names `sample-names.ts`, `tests/shot-words.test.ts` |
| The pieces pages are made of (one closed row, one set of pills, one sheet, one line of moments: use these, don't make another) | `components/common/*`: `fold.tsx`, `pills.tsx`, `hold.tsx`, `moment-line.tsx`, `ask-first.tsx`, `scrub.tsx`, `whole-words.tsx`, `page-loading.tsx`; every `<dialog>` opens through `src/lib/open-sheet.ts`; all of them to try on `/design-system` (`components/design/choices.tsx`) |
| Two phones, one ball (code or link, check number, clock sync, countdown, the second phone's result and how its sound rose passed through and never stored, same-ball check) | `/check/pair`, screens `components/capture/dual/pair-session.tsx`; what a phone knows `src/lib/pair-state.ts` (pure), messages `pair.ts`, the page's own work `pair-live.ts`, kept in the tab `pair-kept.ts`, transport `pair-channel.ts` (Supabase Realtime broadcast), decision `pair-decide.ts`, screen kept on `awake.ts`; `/check?for=pair` brings a checked clip back; `tests/pair.test.ts`, `pair-state.test.ts` (`tests/helpers/two-phones.ts`), `npm run check:pair` (`tests/e2e/pair.mjs` over the stand-in `scripts/checks/realtime.mjs`) |
| Two angles of the same ball (optional, `/angles`) | `src/engine/angles.ts`, `src/components/report/angles-report.tsx`; side and front slots on the Add screen (`src/components/capture/two-videos.tsx`; one video per picker, two at most; its own angle check `twoAngleView`, `scripts/eval/view.probe.ts`) or capture `?angle=<id>`; same ball from the sound `src/engine/same-ball.ts`, `src/lib/capture/audio.ts` (two-video option: or from the movement, `sameBallTwoVideos`, `scripts/eval/motion.probe.ts`); `tests/e2e/two-videos.mjs`, `two-angles.mjs` |
| Category specs (phases, order, views, abstention table per shot) | `src/engine/category.ts` |
| Result contract the report reads (outcome, events with uncertainty, withheld claims) | `src/engine/result.ts`, `timebase.ts`; timeline `report/phase-timeline.tsx`, `result-panel.tsx`; @docs/12-engine-architecture.md |
| Gate against one-clip fixes (same movement, different recording) | `src/engine/eval/*`, `tests/metamorphic.test.ts`, `tests/baselines/metamorphic.json`, `scripts/eval/metamorphic.probe.ts`, `golden.probe.ts` |
| Real-clip dataset and detector gate (labels, manifest, per-slice and leave-one-athlete-out, accept / reject) | `scripts/eval/dataset/README.md`, `label.html`, `dataset.mjs`, `real.probe.ts`, `compare-reports.mjs`, `src/engine/eval/dataset.ts`, `real.ts`, `detectors.ts`; clips in `eval-media/` (ignored) |
| What depends on each event; what the contract costs | `scripts/eval/sensitivity.probe.ts`, `perf.probe.ts` |
| Synthetic fixtures and population; a real batter's own movement filmed every way a phone may (no other shot may pass) | `src/engine/fixtures/*` (`examples.ts`, `kept.ts`), `tests/real-movement.test.ts` |
| Real-media evaluation | `scripts/eval/*` |
| Rolling back the database changes of Batches 5–7 (rehearsed: `scripts/db/check-rls.sh --rollback`) | `supabase/rollback/` |
| Screen map (every flow as the screens met in order; the same data makes the page, its print layout and the PDF to download) | `/design` (`components/design/screen-map.tsx`), `src/lib/screen-map.ts`, `/design/print`, `public/design/` (pictures, `aline-design.pdf`), made by `scripts/design/` (`capture.mjs`, every picture with nothing set up; then `pdf.mjs`: run both after a screen changes), `tests/screen-map.test.ts` (every button it names is one the app has) |
| Shot models (a person's own model of a correct shot: joints placed on a 3D cricketer in kit built from them or on a real batter traced from the owner's clips, an optional bat, exported as text, optionally the thing a confirmed shot is checked against; never read by the analysis, never decides the shot) | @docs/14-shot-models.md; `src/engine/pose-model.ts`, `src/lib/pose-models.ts`, `pose-starters.ts` (+ `.json`, `scripts/pose-starters.mjs`), the figures `src/lib/mannequin.ts` (`components/model/mannequin-view.tsx`) and `src/lib/traced-figure.ts`, `public/art/model-*-side.json`, tracer `scripts/trace/rig.py`, `/models`, `/models/edit`, `components/model/*`, `components/report/model-check-panel.tsx`, `tests/pose-model.test.ts` |
| One motion system for any shot (one rig: skeleton, bat and grip anchors, two-bone reach kept in its plane; a take and a shot file in, a fitted motion out; never read by the analysis) | @docs/15-motion-system.md; `src/engine/rig.ts` (shared with `placeBat`, `dragHandle`, `lib/mannequin.ts`), `src/lib/motion/*` (`types.ts`, `camera.ts`, `fit.ts`, `quality.ts`, `baseline.ts`, `view.ts`), takes `public/motion/takes/` (`scripts/motion/takes.mjs`), shots `public/motion/shots/`, "Shots in motion" `/models/motion` (`components/model/motion-inspector.tsx`), `scripts/motion/report.mjs`, `sheets.mjs` (contact sheets in `docs/motion/`), `tests/rig.test.ts`, `tests/motion-fit.test.ts` |
| Hands on the bat in the illustrations and demonstrations (one rigid bat, two grips, fixed-length arms; the evidence viewer's hand from wrist to handle; the landing's phases; the editor's natural hold) | @docs/16-hands-on-the-bat.md; `generate.ts` (`grip: "rigid"`, `onFrame`), `src/engine/fixtures/grip-report.ts`, `ffdScript({ hold })`, `handOnBat` in `src/lib/viz.ts`, `heldNaturally` in `pose-model.ts`, `scripts/motion/grip.mjs`, `tests/fixture-grip.test.ts`, `editor-bat.test.ts`, `hand-on-bat.test.ts`; pictures `docs/hands/` |
| The hold solved from the owner's clip (arms, hands, bat and its face, from the tracing's outlines; within what an arm can do), and what draws from it: the home batter, the landing's bat, gloves and forearms, the editor's starting poses | @docs/16-hands-on-the-bat.md; `scripts/trace/hold.py`, `public/art/motion-ffd-hold.json`, `scripts/trace/hand-steps.ts` + `hands.mjs`, `ARM_RANGE` / `armTurn` / `naturalArm` in `src/engine/rig.ts`, `withStarterBat` in `src/lib/pose-models.ts`, blade shape `components/common/blade.ts`, `tests/hold.test.ts`, `traced-batter.test.ts` |
| App home's "what next" (last result, the one fix, shots checked; this device only) | `src/components/home/home-next.tsx` |
| App home's moving figure (the owner's real front-foot defence, fitted to the one rig and played from the filmed camera, with the line it reads; a still first, plays only on screen) | `src/components/home/motion-figure.tsx`, take `public/motion/takes/real-ffd-side.json` made from `public/art/motion-ffd-side.json` (`scripts/trace/rig.py`, `MOTION_OUT`) |
| Short on the page, the full text on a tap or a long press (or Enter); one sheet for the whole app | `src/components/common/hold.tsx` (`Hold`, `HoldSheet` in `layout.tsx`), `.hold` in `globals.css`; enforced by `check:pages` (no paragraph of 30+ words on arrival) |
| A `<details>` opened by the address's `#id` | `src/components/common/open-on-hash.tsx` |
| Engine foundations (types and contracts; the scene every measure reads; the vector and statistics helpers; the capture gate; tracks in storage; the batter's own baseline; the delivery's length; everyday wording of a value) | `src/engine/types.ts`, `scene.ts`, `math.ts`, `quality.ts`, `tracks-codec.ts`, `baseline.ts`, `delivery.ts`, `plain.ts` |
| The quality bar and its page checks | `.claude/skills/quality-bar/SKILL.md`, `scripts/checks/pages.mjs` (`npm run check:pages`; the pages it opens `pages-list.mjs`; words without the room they need `crowded.mjs`, shared with `browsers.mjs`; made-up shots, models and signed-in people for every script `tests/e2e/helpers.mjs`), `tests/standards.test.ts`, `.github/workflows/ci.yml` |
| Product docs | `docs/00…10-*.md` |

Checks: `npm run lint && npm run typecheck && npm test && npm run build && npm run check:pages`.
