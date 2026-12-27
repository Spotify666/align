# 13 · Redesign master plan (Phase 0)

Written 2026-11-11. A plan only: no code changed. Nothing in it is built yet unless it says so.
Batch 1 does not start until the product owner approves this and answers section 16.

Three things to know before reading:

- **The reference site was not reviewed.** `pitchwolf.ai` is not reachable from the session that
  wrote this (network policy). The plan uses the principles named in the brief (one primary
  action, proof over claims, capture → analysis → improvement, separate player and coach
  journeys), not a reading of that site. Nothing here can have been copied from it.
- **None of the six named design skills is installed** (Emil Kowalski, Impeccable, Taste, Framer
  Motion skill, 21st.dev, UI UX Pro Max). Installed and usable: the project's `frontend-design`
  and `webapp-testing` skills, `dataviz`, and the `motion` library (v13) already in
  `package.json`. Ultracode is not enabled and the project forbids sub-agents: one workflow.
- **The brief contradicts five standing project rules** (`CLAUDE.md`). They are listed in
  section 16 as decisions, not assumed away.

## Status

| Batch | State |
|---|---|
| 0 Plan | Approved 2026-11-11 |
| 1 Foundation and landing | **Shipped 2026-11-11** (see "Batch 1 as built" at the end) |
| 2 Analysis interaction | **Shipped 2026-11-12**, in four parts (see "Batch 2 … as built"). Left for later batches, as planned: identifying without a choice inside the engine for more shots (4), live pairing of two phones (7). Not done: the processing steps of the capture flow are still one component |
| 3 Report, evidence, 3D, PDF | **Shipped 2026-11-14**, in five parts (see "Batch 3 … as built"): the report in six sections, the PDF from a print layout, landmark figures, one drawing rule and the 3D view in words, the Comparison section (with the two-angle report folded in) |
| 4 Levels and parameters | **Shipped 2026-11-14** as far as it can go without real clips: `present()`, focus groups and level counts, the report's checks by level and focus; the availability matrix; wrist–elbow specified and off. **Waiting on labelled real clips** (each would change what is measured or accepted): body measurements used; identify-without-choice inside the engine |
| 5 Reference library | **Shipped 2026-11-14** as far as it can go without a licence: `aline.similarity/1`, provenance on every reference, the batter's usual; the reference tables with rights (row-level security), the library page, recording and withdrawing a permission. **Waiting on the first signed permission** (decision 8): a licensed reference, and overlays and the PDF with one (nothing to overlay until a reference carries a pose track) |
| 6 Coach workspace | **Shipped 2026-11-14**: squads, the review queue (unreviewed first, then the least clear recordings), the coach's own assessment beside Aline's result, assignments, the player's view of both, history, CSV export; tables with row-level security and an audit trail; a parent's or guardian's agreement before a player under 18 shares with a coach |
| 7 Dual angle | **Rebuilt 2026-12-26** ("Two phones, rebuilt"); first shipped 2026-11-14 (pass-through, decision 11): pairing two phones with a code and a check number, clock sync, a shared countdown, the second phone's result sent to the first (never video), the same-ball check before combining, rejoining after a drop. Not verified: two real phones over the live connection |
| 8 Hardening | **Shipped 2026-11-14** (see "Batch 8 as built"). Not verified: real phones (pairing, camera line-up, Save as PDF), a screen reader's speech |
| 9 Calmer, for every age, on every device | **2026-12-25** (see "Every age, and less of everything" at the end): what a report draws and lists follows the age group; every page cut again; a result to send as a picture; 1,000 people at once tried; three browser engines tried |
| 10 One lifelike batter | **2026-12-27** (docs/15): every drawn figure replaced by one, on every screen |

## 1. Diagnosis

Measured on the production build, phone width (390 px), 4× CPU slowdown:

| Page | JS | All bytes | LCP | Blocking time | Layout shift | Targets under 40 px | Page height |
|---|---|---|---|---|---|---|---|
| `/` landing | 305 KB | 539 KB | 0.44 s | 180 ms | 0 | 6 of 9 | 938 px |
| `/home` | 231 KB | 436 KB | 1.19 s | 171 ms | 0 | 15 of 26 | 3,278 px |
| `/analyse` | 562 KB | 9.9 MB | 0.98 s | 1,977 ms | 0.058 | 12 of 23 | 1,337 px |
| `/sample/valid_ffd` | 492 KB | 907 KB | 0.34 s | 543 ms | 0 | 6 of 14 | 844 px |
| `/coach` | 498 KB | 920 KB | 0.84 s | 267 ms | 0.064 | 4 of 12 | 946 px |
| `/progress` | 350 KB | 550 KB | 0.85 s | 134 ms | 0.076 | 5 of 15 | 924 px |
| `/profile` | 405 KB | 604 KB | 0.87 s | 207 ms | 0.058 | 9 of 21 | 1,870 px |
| `/guide` | 498 KB | 922 KB | 1.16 s | 270 ms | 0 | 27 of 43 | 10,317 px |

Every page has one `h1`, the four landmarks, no unnamed controls, no images without `alt`, no
sideways scroll. That is a sound base.

**What is strong and must survive**

- Analysis on the device; honest abstention; a five-sentence summary before detail.
- An evidence contract already exists (`aline.result/1`): outcome, moments with uncertainty,
  measures tied to frames, withheld claims, confidence per layer. The redesign reads it.
- Category specs (`category.ts`): adding a shot is a spec, not a pipeline edit.

**What is weak**

1. **The landing proves nothing.** One screen, two shot-specific buttons, no sample of what
   comes back, no player or coach path, no statement of what is supported or experimental.
2. **The product is framed as "a defence checker".** Navigation says "Analyse a defence"; four
   places carry "Check front-foot / back-foot defence". The user must pick the shot before the
   engine sees it.
3. **Capture opens heavy.** `/analyse` moves 9.9 MB (pose models) and blocks for about 2 s on a
   slow phone, behind a screen titled "Add your shot" with four differently named options.
4. **Small touch targets** on every page (4 to 27 controls under 40 px).
5. **Layout shift** of 0.06–0.08 on coach, progress, profile and analyse.
6. **`/guide` is 10,317 px** of reading on a phone.
7. **Age stands in for ability.** `ageBand` drives report wording (`readingLevel`).
8. **Coach is an invite code and a queue** (136 lines). No squads, assignments or assessment.
9. **The PDF is text plus one image** (`jsPDF`). Advice is not shown on frames.
10. **Profile holds height, hand and age band only.** No limb dimensions.
11. **"Dual angle" is two uploads checked afterwards** (sound, then movement). There is no
    two-device session, code or countdown.
12. **Illustrations are solid silhouettes** that look more certain than the data behind them.
13. **Internal words reach the screen**: "prototype confidence", "fixture tracks", "classifier".

## 2. Existing experience map

| Route | What it is today | Fate |
|---|---|---|
| `/` | Minimal opening: headline, two shot buttons, sample link | Rebuilt (Batch 1) |
| `/home` | App home: two guides, hand roles, sample reports | Rebuilt as application home (Batch 2) |
| `/analyse` | Capture flow, 1,889 lines in one component | Becomes `/check`; `/analyse` redirects (Batch 2) |
| `/angles` | Combined report for two angles | Folds into the report's Comparison and dual-angle (Batches 3, 7) |
| `/report/[id]`, `/sample/[key]` | Report: summary, then "Details" | Six sections (Batch 3) |
| `/sessions`, `/progress` | Saved analyses; trends | Restyled (1), rebuilt (3) |
| `/coach` | Invite and queue | Coach workspace (Batch 6) |
| `/profile` | Hand, height, age band, cloud save | Profile and measurements (Batch 2) |
| `/guide` | Long how-to | Split: How it works (public), capture guidance (in flow) |
| `/science`, `/privacy` | Method and privacy | Kept, rewritten to the new voice (Batch 1) |
| `/design-system` | Token and component page | Becomes the living spec (every batch) |
| `/visitors`, `/signin`, `/auth/callback`, `/api/*` | Owner tools and plumbing | Unchanged |

Engine and data dependencies the UI reads: `AnalysisPayload` (`align.analysis/1`, stored),
`AnalysisResult` (`aline.result/1`, built on open), `CaptureObservation` (tracks),
`CategorySpec`, `plainSummary` (`summary.ts`), `signature.ts` + Supabase `shot_profiles`
(match %), local store (`store.ts`), cloud (`cloud.ts`). Supabase tables that exist:
`profiles, analyses, analysis_payloads, observations, metric_values, reports, baselines,
shot_profiles, coach_invites, coach_links, consents, annotations, audit_log, media_objects,
registry_versions, visits, visit_keys, site_admins`.

3D today: one `three.js` viewer (`report/scene-3d.tsx`, 507 lines), loaded on demand inside the
report, low-power renderer, paused off-screen, honours reduced motion. Nothing 3D on the landing.

## 3. Information architecture

```
Public                          Application (same shell, signed in or local)
/              Landing          /home        What to do next, last result, progress at a glance
/how-it-works                   /check       Check your shot (upload, record, dual angle)
/sample        Sample analysis  /sessions    Every analysis
/levels        Analysis levels  /progress    Change over time
/players                        /library     Reference library (yours, coach's, licensed)
/coaches                        /coach       Coach workspace
/science       Science and validation        /profile     Profile and measurements
/privacy                        /settings    Level, language, theme, data
```

The landing answers "what is this and should I try it". The application home answers "what do I
do next". They share the header, tokens and the one primary action, **Check your shot**.

## 4. Visual direction

**Idea: the line.** Aline already has one thing no other product has: the batter's line (head,
front shoulder, front knee, front foot). The identity is a single orange line that runs through
real joints on a dark field, drawn on real pitch geometry. Orange is never a surface; it is the
line, the moment being looked at, and the one primary button.

**Colour** (contrast computed against WCAG 2.1; to be re-checked in a unit test in Batch 1)

| Token | Value | Use | Contrast |
|---|---|---|---|
| `field` | `#050505` | Page | — |
| `ground` | `#121212` | Sections, sheets | — |
| `raised` | `#1A1A1A` | Controls, rows | — |
| `rule` | `#2A2A28` | Hairlines, crease marks | non-text |
| `chalk` | `#F4F1E8` | Text | 18.0:1 on field |
| `dust` | `#A9A59D` | Secondary text | 8.3:1 on field, 7.1:1 on raised |
| `line` (orange) | `#FF6A00` | The line, focus, primary button | 7.1:1 on field |
| `line-soft` | `#FF8A35` | Trails, hover | 8.7:1 on field |
| `ok` / `warn` / `bad` | `#7FB89A` / `#E0B354` / `#E8736A` | State, always with a word or icon | 9.0, 10.4, 6.9:1 on field |

- **Primary button: orange with near-black label** (7.1:1). White on orange is 2.9:1 and fails.
- **Daylight theme** (proposed, see 16.2): cricket is played in sun. `chalk` paper, black ink,
  orange text darkened to `#B54700` (4.8:1). The PDF uses this theme.
- No gradients as decoration, no glow on cards, no glass. Depth comes from the three surfaces.

**Type**

- Display: **Archivo** (variable, width 112–125, weight 700–800): wide, scoreboard-like, open
  licence. Headlines and big numerals only.
- Text: **Geist** (already loaded). Numbers use its tabular figures; **Geist Mono and Caveat are
  dropped** (two fewer font files).
- Scale (ratio 1.25): 13, 15, 17, 21, 27, 34, 44, 56, 72. Sentence case everywhere except the
  one hero eyebrow the brief asks for. Body lines under 70 characters.

**Layout**: lanes, not cards. Content sits in full-width lanes separated by crease-like rules;
a 4-column grid on phones, 12 on desktop; 8 px spacing unit; radius 4 px on controls, 0 on lanes.
Targets are 44 px minimum.

## 5. Motion and 3D

**Tokens**: `feedback` 140 ms, `detail` 200 ms, `section` 240 ms, `narrative` 480 ms; ease
`cubic-bezier(.2,.8,.2,1)`; one spring (stiffness 380, damping 34) for sheets and the level
selector via `motion`. Everything else is CSS. Under `prefers-reduced-motion` every transition is
an instant state change and the hero is a still.

**Hero: recommended approach is Canvas 2D with its own projection, not WebGL.** The scene is a
few hundred line segments and points. A 2D canvas with a small perspective projection draws that
in about 10 KB of code with no library; `three.js` stays where it is needed, in the report.

- **Source**: the pose track of a real engine fixture (`fixtureWorld`), so the hero is actual
  engine data, not an invented animation. It is labelled "generated example".
- **Scene**: pitch plane with creases and stumps to scale; a jointed line figure playing one
  defence on a slow loop; the ball's path and bounce; a pulse of orange travelling foot → knee →
  hip → shoulder → hands → bat; a sparse field of drifting points (≤ 300).
- **Response**: pointer or tilt turns the camera by at most 4°. Scrolling the first screen
  freezes the figure at contact, the joints become landmarks, and three labels appear as real
  HTML over it (head over front foot, front knee, contact).
- **Loading**: the headline is the largest paint, in HTML. A server-rendered SVG of the same
  pose is the poster. The canvas code loads when the browser is idle and only if motion is
  allowed, `Save-Data` is off and the device reports ≥ 4 GB memory; otherwise the poster stays.
- **Cost controls**: pauses when off-screen or the tab is hidden; 30 fps on phones; device pixel
  ratio capped at 1.5 (phone) and 2 (desktop); stops after 8 s without input and resumes on
  input. Never captures scroll. The CTA is above it in the DOM and in tab order.

**Report viewer (Batch 3)** keeps `three.js`, rebuilt on the result contract: skeleton with
per-joint confidence (dashed when hidden, absent when unseen), pitch plane, axes, camera badge,
body / bat / ball layers, phase stepping, user / reference toggle, side by side, ghost only when
comparable, text alternative (a table of the same frames).

## 6. Component system

- **Tokens**: colour, type, space, radius, motion, layer. Scoped under `[data-ui="2"]` so old
  and new coexist until Batch 3 (this is also the rollback switch).
- **Primitives**: Button (primary, secondary, quiet), IconButton, Field, Select,
  SegmentedControl, ChoiceChip, Tabs, Sheet, Dialog, Toast, StatusPill, Progress, Skeleton.
  Each with rest, hover, focus-visible, pressed, disabled, loading, error.
- **Domain**: EvidenceFrame, LandmarkOverlay, PhaseTimeline (exists), LayerConfidence (exists
  as "How sure each part is"), MetricRow + RangeBar (exists), ComparePair, SimilarityBreakdown,
  PitchGuide, CaptureOverlay, LevelSelector, FocusAreaPicker, ReferenceCard (with rights badge),
  QueueRow, DrillStep.
- **States** for every screen: loading, empty, partial evidence, failed, offline.

## 7. Terminology

| Today | Becomes |
|---|---|
| Analyse a defence; Check front-foot / back-foot defence | Check your shot |
| Add your shot | Upload your shot |
| Choose a video | Upload a video (Movement analysis) |
| Choose photos | Per-frame form check (2026-12-25: "Check photos") |
| Record a video | Record a shot |
| Two angles of one ball | Dual-angle capture (2026-12-25: back to "Two angles of one ball", in plain words) |
| Valid front-foot defence | Shot identified: front-foot defence |
| This appears to be a pull, not a … | Shot identified: pull. Aline doesn't grade this shot yet. |
| We can't confirm a … | We need a clearer recording (with the reason) |
| Match % | Movement similarity (with its breakdown, or "not comparable") |
| Details | Evidence, Training, Comparison, Progress, Technical details |
| prototype confidence / classifier / fixture tracks | Only in Technical details |
| Age band (drives wording) | Analysis level (Beginner, Amateur, Professional); age optional |

Photos: "A photo shows one moment. It can't show timing, the ball or which shot was played."

## 8. Flows

**Player**: Landing → Check your shot → choose Upload a video / Record a shot / Per-frame form
check / Dual-angle capture → (first time) level, optional focus areas, optional "what did you
mean to play" → capture guidance → recording check → analysis with staged progress → report
Summary → Evidence → Training → retest. Failure at any step says what to change.

**Reference comparison**: report → Comparison → choose reference (my best, my baseline, coach's
standard, licensed athlete) → comparability check (shot, view, hand, frame rate, landmarks) →
either side-by-side frames at matched phases with a domain breakdown and its confidence, or
"not comparable" with the reason and what would make it so.

**Coach**: Coach workspace → squad → queue (unreviewed, low confidence first) → open a
player-shared session → engine result (read only) beside coach assessment (own fields) → assign
focus, drill, retest target, reference → mark reviewed → player sees coach notes labelled as
the coach's → export. Every action lands in the audit history.

## 9. Data and contract changes (proposed)

| Change | Where | Batch |
|---|---|---|
| `session`: `{ level, focusAreas[], intended, presentationVersion }` saved with each analysis | store, cloud, `analyses` | 2 (UI), 4 (logic) |
| `present(result, level, focus) → ReportModel`: pure; the engine payload is identical at every level (tested) | `src/engine/present.ts` | 4 |
| `CategorySpec.focusGroups`, `levels` (which measures surface, in what order) | `category.ts` | 4 |
| Identify without a chosen shot: try each supported category's own gate, accept at most one | `analyze.ts` orchestration, no threshold change | 4 (Batch 2 uses today's "looks like the other defence" hand-off) |
| `BodyProfile`: height, arm span, upper arm, forearm, shoulder width, leg length, batting side, dominant hand; each `measured` / `estimated_from_video` / `not_provided` | store, `profiles` | 2 (UI), 4 (use) |
| Metric availability matrix from `metrics[].requires` × view × signals | `category.ts`, Science page | 4 |
| Wrist–elbow synchronisation: provisional spec only (rationale, phases, landmarks, views, formula, uncertainty); enabled after labelled examples and a coach's review | registry, `docs/` | 4 |
| `reference_athletes`, `reference_shots`, `reference_assets` (rights, provenance, permitted use, visibility) | Supabase + RLS | 5 |
| `aline.similarity/1`: `{ comparable, reasons[], domains{alignment, footwork, timing, bat_path}: { score|null, confidence }, overall|null }` | `src/engine/similarity.ts` | 5 |
| `squads`, `squad_members`, `coach_assessments`, `assignments`, `review_status` (reusing `coach_links`, `consents`, `annotations`, `audit_log`) | Supabase + RLS | 6 |
| `capture_sessions` (code, roles, state, clock offsets); only session state and pose tracks travel, never video; rows expire | Supabase Realtime | 7 |
| PDF from a print layout of the report (`/report/[id]/print`), `jsPDF` kept as fallback | report | 3 |

## 10. Legal and licensing risks

| Risk | Handling |
|---|---|
| A named professional's name, image or footage (the Virat Kohli example) | Not used. Library launches with the user's own best, coach-approved models and generated references. Every asset row carries rights, source, permitted use and expiry; nothing is visible without them. |
| Broadcast clips | Owned by boards and broadcasters. Never stored or shown. |
| "AI cricket coach", coach endorsements | "AI-assisted cricket analysis". No endorsement wording without a named, contracted coach. |
| Medical or injury claims | None. "Not a medical assessment" stays on every report. |
| Minors | Age stays optional; coach sharing by a minor needs a guardian's consent. Needs legal review for the markets served before Batch 6. |
| Research datasets used for calibration (KU CricShot) | Check its licence before any of it becomes a visible reference. |
| Fonts | Archivo and Geist are open-licensed; licence files committed. |
| Reference site | Not reviewed, nothing copied; Aline's layout comes from its own "line" idea. |

## 11. Performance risks

| Risk | Budget and control |
|---|---|
| Hero costs paint or battery | Hero code ≤ 15 KB gzipped, loaded on idle; landing JS stays ≤ 305 KB before it; LCP ≤ 0.8 s and blocking ≤ 200 ms at 4× slowdown; zero frames drawn off-screen (tested) |
| Dark theme repaints large areas | No blur, no fixed backgrounds, no shadows |
| New fonts shift layout | One variable display file, `size-adjust` fallback; layout shift ≤ 0.02 on every page |
| `/check` still blocks 2 s | Models load after the first choice, not on arrival (Batch 2 target: blocking ≤ 600 ms before interaction) |
| Three.js on the report | Stays lazy; never on the landing |

## 12. Accessibility risks

| Risk | Control |
|---|---|
| Orange used as the only signal | State always carries a word or icon; orange is emphasis |
| Text over a moving canvas | Text sits on `field` beside or above the canvas, never on it; labels have a solid backing |
| Canvas is invisible to screen readers | Canvas is `aria-hidden`; the same content is real text and a list |
| Motion sickness | Reduced motion gives stills; pointer response capped at 4°; nothing auto-scrolls |
| Small targets (today 4–27 per page) | 44 px minimum, tested per page |
| Level selector hides information | "What else was checked" is always one tap away at every level |
| Colour-only meaning in the PDF | Print theme, patterns and labels |

## 13. Batch plan

Each batch: its own branch from `main`, baseline tests recorded, only its scope, tests with the
change, desktop + phone + reduced-motion checks, before/after screenshots, performance numbers,
`lint`, `typecheck`, `test`, `build`, a PR merged after green CI and verified in production
(decision 15), then a report before the next batch.

| Batch | Scope | Main files | Engine touched |
|---|---|---|---|
| 1 Foundation and landing | Tokens, type, primitives, landing, hero, navigation, trust copy | `globals.css`, `layout.tsx`, `app/page.tsx`, `components/landing/*`, `components/ui/*` (new), `app-shell.tsx`, `design-system/page.tsx`, `science`, `privacy` | No |
| 2 Analysis interaction | `/check`, terms, level and focus pickers, measurements, pitch guide, camera overlay, dual-angle shell, states | `components/capture/*` (split the 1,889-line flow), `app/check`, `profile-page.tsx`, `store.ts` (session fields) | No (reads today's engine) |
| 3 Report, evidence, 3D, PDF | Six sections, landmark figures, evidence viewer, 3D viewer, comparison UI on fixtures, print PDF | `components/report/*`, `lib/pdf.ts`, `app/report/[id]/print` | No |
| 4 Levels and parameters | `present()`, focus rules, body normalisation, availability matrix, wrist–elbow (provisional), identify-without-choice | `engine/present.ts`, `category.ts`, `summary.ts`, `registry.ts` | Yes, presentation and new measures; acceptance thresholds untouched |
| 5 Reference library | Tables, rights, comparability gate, similarity domains, overlays, PDF | `engine/similarity.ts`, `lib/compare.ts`, `app/library`, Supabase | Yes (comparison only) |
| 6 Coach workspace | Squads, queue, assessment, assignments, audit, exports | `components/coach/*`, Supabase + RLS | No |
| 7 Dual angle | Sessions, QR / code, roles, countdown, sync, same-delivery check | `components/capture/dual/*`, `engine/same-ball.ts`, Supabase Realtime | Yes (sync contract) |
| 8 Hardening | Budgets, audits, devices, flags, rollout | Cross-cutting | No |

**Rollback**: the new look lives under `[data-ui="2"]` and a flag (`NEXT_PUBLIC_UI`, overridable
by cookie for review). Turning the flag off restores the current product; Vercel can also
promote the previous deployment. Database changes (Batches 5–7) are additive only.

## 14. Acceptance criteria

| Batch | Passes when |
|---|---|
| 1 | Token contrast test green (AA for every text pair); landing budgets in section 11 met; hero draws 0 frames off-screen and under reduced motion; keyboard reaches the CTA first; phone and desktop screenshots; engine golden snapshot identical; build green |
| 2 | Whole flow completes on fixtures for video, photos and dual-angle shell; empty, loading, failed, success states shown; camera overlay degrades to static guidance without sensors; screen-reader pass; no threshold or registry change |
| 3 | Valid, another-shot, unclear and failed fixtures each render all six sections correctly; nothing drawn for unseen joints; PDF renders with frames, no clipped charts, readable in greyscale; 3D has a text alternative |
| 4 | Engine payload byte-identical across the three levels; each level surfaces only available measures in its range (5–7, 10–14, all); a serious finding outside the chosen focus is still shown; wrist–elbow labelled provisional and off until validated |
| 5 | No similarity when shot, view or landmarks are incompatible; every reference shows provenance; no asset visible without rights; own-baseline fallback works |
| 6 | Role and consent tests; a coach edit never changes engine output; audit trail complete |
| 7 | Two different deliveries are never paired silently; sync confidence shown; one device failing is recoverable; only declared data leaves a device |
| 8 | All tests, build, no console errors, real-device pass, accessibility and performance reports, security review, migration and rollback rehearsed |

## 15. Batch 1, exactly

In: design tokens under `[data-ui="2"]`; Archivo + Geist; primitives with all states; the new
landing (hero, one CTA, three steps, sample-report preview built from a real fixture result,
levels explained, reference-comparison preview marked "coming", coach preview marked "coming",
privacy and validation status, player and coach entry points, closing CTA); header and mobile
navigation with **Check your shot**; `/science` and `/privacy` copy; `/design-system` updated;
a contrast unit test; a landing smoke test (renders without the canvas, reduced motion, tab
order); `docs/07-design-system.md`; before/after screenshots and numbers.

Out: anything under `src/engine`, the capture flow, the report, the PDF, Supabase, the coach
page's behaviour. `/analyse` keeps working; the CTA points to it until Batch 2.

Wireframe, phone:

```
┌──────────────────────────────┐   ┌──────────────────────────────┐
│ Aline              ☰         │   │ 1 Upload or record           │
│                              │   │ 2 See the evidence           │
│ AI-ASSISTED CRICKET ANALYSIS │   │ 3 Train and improve          │
│ Every shot,                  │   ├──────────────────────────────┤
│ explained.                   │   │ A real result (sample)       │
│ Upload a cricket shot. Aline │   │ [frame with the line]        │
│ identifies the movement …    │   │ Shot identified · what was   │
│ [ Check your shot ]          │   │ good · what to fix           │
│  View a sample analysis      │   │  View the sample analysis    │
│                              │   ├──────────────────────────────┤
│   · figure on the pitch ·    │   │ Three levels, one engine     │
│   ──── the orange line ────  │   │ Beginner · Amateur · Pro     │
│                              │   ├──────────────────────────────┤
│ Private by design ·          │   │ For players │ For coaches    │
│ Evidence-backed ·            │   ├──────────────────────────────┤
│ Coach-review ready           │   │ What is graded today, what   │
└──────────────────────────────┘   │ is experimental, what stays  │
                                   │ on your phone                │
                                   │ [ Check your shot ]          │
                                   └──────────────────────────────┘
```

The landing must state plainly: two shots are graded today (front-foot and back-foot defence);
other shots are identified where possible and not graded; ranges are provisional; the engine is
not yet validated on real athletes.

## 16. Decisions

**Taken by the product owner, 2026-11-11**

| # | Decision | Answer |
|---|---|---|
| 1 | Replace the sage two-tone rule and the "no moving canvas on a scrolling page" rule | **Yes.** Black and orange; the hero pauses off-screen, stops when idle, still under reduced motion |
| 2 | Daylight (light) theme | **Keep both.** Dark by default; light for outdoor use and the PDF |
| 3 | Level replaces age as the driver of wording | **Level decides.** Age optional; milliseconds only in Professional → Technical details. **Amended 2026-12-25** ("it should be based on age group so visual feed is appropriate"): the age group decides what is drawn and how much is listed, and under 13 always gets the plainest words; within the other ages the level still decides |
| 4 | Reference site not reviewed | **Proceed without it** |
| 5 | Positioning line | "AI-assisted cricket analysis", as in the brief |
| 6 | Hero technology | **Canvas 2D** |
| 7 | "Check your shot" while two shots are graded | **Say it plainly** on the landing |
| 14 | Typeface | **Archivo + Geist** |
| 15 | How batches reach production | **Merge after green CI**, production verified, then report (standing rule 6 stays; this replaces "draft PR, no automatic merge" in the brief and in section 13) |

2026-11-14: the international batters' line stays, labelled; a licence covers what, where and how long;
first players wanted: Virat Kohli and Sachin Tendulkar, not added until their own permission and a usable
recording exist. Still open, none blocks Batch 1: 8 (who asks players and records licences), 9 (left-handers never
flipped: standing rule 7 holds unless changed), 10 ("match %" renamed), 11 (dual-angle through
Supabase: pass-through only, nothing stored, 2026-11-14), 13 (players under 18: a parent's agreement first, 2026-11-14; legal advice for the markets served still to take). 12 (PDF from a print layout): yes, 2026-11-13 ("Continue" after it was proposed).

**As first asked**

1. **Replace the standing design rule?** Today: two tones, sage-cream paper, flat, "never a
   continuously rendering canvas on a page that scrolls". The brief asks for black and orange and
   a moving hero. Recommended: yes, with the hero paused off-screen and stopped when idle.
2. **Keep a daylight (light) theme** for outdoor use and print? Recommended: yes.
3. **Level replaces age as the driver of wording?** Today `ageBand` sets the language, and
   reports never show milliseconds. Recommended: level decides; milliseconds allowed only in
   Professional → Technical details; age stays optional.
4. **The reference site was not reviewed.** Allow `pitchwolf.ai` on the environment's network
   and I will review it, or proceed on the principles in the brief.
5. **Positioning line**: "AI-assisted cricket analysis" (recommended) rather than "AI cricket
   coach".
6. **Hero technology**: Canvas 2D (recommended, about 10 KB) or WebGL.
7. **"Check your shot" while only two shots are graded.** Recommended: say so on the landing
   and in the flow; never imply any shot can be graded.
8. **Reference library seed**: own best, coach-approved models and generated references only,
   until a licensed athlete is signed. Who can sign licences?
9. **Left-handers**: similarity is computed in a common frame, but video is never flipped
   (standing rule 7). Confirm.
10. **Existing "match %"** becomes "movement similarity" with a breakdown, and disappears when
    recordings are not comparable. Confirm.
11. **Dual-angle coordination through Supabase** (session state and pose tracks, never video).
    Acceptable?
12. **PDF from a print layout** rather than `jsPDF`. Confirm.
13. **Minors**: who gives legal sign-off on consent before the coach workspace ships?
14. **Typeface**: Archivo for display, Geist for text. Confirm or name an alternative.
15. **Draft PRs, no automatic merge** for this programme, overriding standing rule 6 ("ship it").

## Batch 1 as built (2026-11-11)

**Built**: the second design's tokens under `:root[data-ui="2"]` (dark, and daylight on
`data-theme="light"`); Archivo for display; the new landing (`src/app/page.tsx`) with one
primary action, three steps, a sample made by the engine from a generated example, levels,
players and coaches, "what is true today"; the figure (`hero-figure.tsx`, `hero-geometry.ts`)
in Canvas 2D over a server-drawn still; navigation says "Check your shot" (one link instead of
two per-shot ones). No file under `src/engine` changed; verdicts and reasons are identical on
the 156 golden cases.

**Measured**, production build, phone width, 4× CPU slowdown:

| | Before | After | Budget |
|---|---|---|---|
| Largest paint | 0.44 s | 0.21 s | ≤ 0.8 s |
| JavaScript | 305 KB | 216 KB | ≤ 305 KB |
| All bytes | 539 KB | 494 KB | — |
| Blocking time | 180 ms | 131 ms | ≤ 200 ms |
| Layout shift | 0 | 0 | ≤ 0.02 |
| Targets under 44 px | 6 | 0 | 0 |
| Frames drawn off-screen / under reduced motion | — | 0 / 0 | 0 |

Two things found on the way: the page-entry fade started every page fully transparent, which
delayed first content to about 1 s on a slow phone and hid the headline from the largest-paint
measure (the landing is exempt now); and link prefetching, not the figure, was what grew the
bundle (only the primary action is prefetched).

**Not done in this batch, though planned for it**: `/science` and `/privacy` copy and the
`/design-system` page are restyled by the tokens but not rewritten; Geist Mono and Caveat are
still loaded (illustrations use them until Batch 3); the first-design intro curtain remains on
`/home`. The figure has no bat or ball: the generated track carries none in 3D, and none was
invented. Levels, reference comparison and squads are described on the landing as in
development, because they are.

**Not verified**: a real phone; Safari and Firefox; a screen reader (structure and tab order
were checked, speech was not).

### The landing figure, changed the same day (owner's feedback)

The first figure was a jointed line figure playing the generated example. The owner, on a real
phone: "nowhere close to what human biomechanics show a cricket shot", then of the idea of a
drawn batter at all: "don't just stick to the TED-Ed thing". Both right. The movement comes from
a scripted, generated example, not from a person, so no way of drawing limbs makes its arms
move like a human's; a fuller mannequin was built and discarded for the same reason.

What ships instead is **the line as an instrument** (`instrument()` in `hero-geometry.ts`): a
side elevation to scale (ground, stumps, both feet, bat, ball) and the three things Aline reads
above the front foot, each with the engine's own range, travelling into place as the ball
arrives. It draws only what the engine measured, including the example's fault (head behind
the line, the same finding as the sample report). No person is depicted.

**Still the better hero, and not possible yet**: a real clip of a real batter with the engine's
real overlay. It needs one clip the owner has the rights to.

## Batch 2, first part, as built (2026-11-11)

- `/check` is the way in ("Check your shot"); `/analyse` still works for older links.
- Capture terms: Upload a video (Movement analysis), Per-frame form check, Record a shot,
  Dual-angle capture.
- **Analysis level** (`components/capture/analysis-options.tsx`, `LocalProfile.level`): Beginner,
  Amateur, Professional. It decides the report's wording now (`readingLevel(ageBand, level)`):
  the same sample reads "Get your head over your front foot" at Beginner and adds the value
  and its target at Professional. Age only stands in when no level is chosen. Nothing measured
  changes.
- **Focus areas**: eight, optional, saved with the profile and with each analysis
  (`StoredAnalysis.session`). They do not reorder the report yet, and the screen says so.
- Not touched: `src/engine` apart from `readingLevel`'s extra argument (wording only).

**The landing hero** stays the instrument view. A human figure driven by a real batter's pose
track was built and not shipped (it read as a mannequin). The owner pointed to a YouTube video
and to professionals' defences as reference; neither could be opened from the session (no
access to video sites), and no video file was in the session's storage. Open: needs a clip
file, or screenshots of the reference, sent in the chat.

## Batch 2, second part, as built (2026-11-11)

- **Capture-position guide** (`components/capture/pitch-guide.tsx`): a plan of the pitch drawn to
  scale, with the two camera positions Aline reads (side-on, 6–8 m square of the crease; straight
  behind the bowler's stumps), what each must keep in the picture, and where not to film from.
  Static guidance: it uses no camera or sensors. It replaces the old placement diagram on the
  check screen and on `/guide`.
- **Body measurements** (`LocalProfile.body`, Profile page): arm span, shoulder width, upper arm,
  forearm, leg length. All optional, each "not provided" until given, kept on the device, with
  why each would help. **Not used in the analysis yet**, and the page says so (Batch 4).
- The analysis level can also be set from the Profile page.


## The landing, changed again (2026-11-11, owner's feedback)

"UI feel should be similar to cricshot… the illustration is still bad… similar to this YouTube
video where every arm action is clearly understandable with movement."

- **Feel**: cricshot's (sentence-case headline with one accented word, a pill label, pill
  buttons, a row of plain numbers, rounded panels) in the colours decided in section 16. This
  replaces "lanes, not cards" and the wide scoreboard display type of section 4; orange is still
  never a surface. Pill buttons and the display type apply app-wide (two CSS rules under
  `[data-ui="2"]`); the other pages are otherwise unchanged.
- **Hero**: a line drawing of a batter (`batter-art.ts`) instead of the instrument view, which
  moved down beside the sample result. Key poses drawn by hand (stance, backlift, mid-stride,
  hands down, plant, contact), joined by a monotone cubic so planted feet stay planted; kit
  drawn as outlined silhouettes that hide what is behind them; both hands on the handle by
  construction. Canvas 2D (`Path2D`) over a server-drawn SVG still; four moments to stop on.
- **Honest limits**: it is an illustration and labelled as one. It is not traced from footage,
  so it has the clean look of a diagram, not the hand-drawn look of the reference. One batter,
  right-handed; a left-hander's own drawing is not made yet (it must be drawn, not mirrored).

Measured, production build, phone width, 4× CPU slowdown: largest paint 0.23 s, blocking
160 ms, JavaScript 222 KB, all bytes 507 KB, layout shift 0, targets under 44 px 0, frames
drawn off-screen, while held on a moment, or under reduced motion 0.

## Batch 2, third part, as built (2026-11-12)

- **Line up the camera** (`components/capture/camera-line-up.tsx`, `lib/capture/line-up.ts`,
  `tests/line-up.test.ts`): a full-screen dialog from "Check your shot". The phone's live
  picture with a frame for the batter and a line for the feet; what the picture shows, read by
  the same pose model the analysis uses (whole batter in the picture, a usable size, one person,
  phone turned the right way for the chosen camera position); a level from gravity
  (`devicemotion`), in portrait or landscape. "Record now" then opens the phone's own camera:
  a web page records at a lower frame rate and quality than the camera app, and the analysis
  needs the better recording, so the overlay lines the phone up and the camera app records.
- **Degrades**: no camera or permission refused → the same frame and the written steps; no
  tilt sensor → it says so; iPhones ask before giving motion ("Turn on the level"); the pose
  model failing to load → the frame only.
- Guidance, not a gate: the recording is still checked before it is analysed. Its sizes are the
  capture guide's words, not engine thresholds. Nothing is recorded, saved or sent.
- The old small framing check under "How to film" (first design, a stick figure) is removed.

**Not verified**: a real phone's camera and motion sensor (tested with Chromium's stand-in
camera and injected motion readings), iOS Safari's motion permission, a screen reader.

## Batch 2, fourth part, as built (2026-11-12)

- **One entry without choosing the shot** (`src/engine/identify.ts`, `shot-chooser.tsx`):
  "Which shot?" is optional; "Aline tells" is the default. `analyzeUnchosen` runs the front-foot
  analysis and, only when its result points to the other shot (`pointsTo`: "looks like a
  back-foot defence", or named one), that shot's analysis on the same tracks. A result that is
  accepted when asked is never changed; a shot neither analysis accepts is not accepted
  (`tests/identify.test.ts`: fixtures, the evaluation set, the population, the real tracks).
  The report's own switch now reads the same rule. `StoredAnalysis.session.intended` records
  what the batter named (null: left to Aline). Section 9's fuller version (each category's gate
  tried in the engine) stays in Batch 4.
- **Wording**: an unconfirmed result for an unnamed shot says "Aline can't tell which shot this
  is" / "Aline doesn't grade this shot yet" (`plainSummary`, `unchosen`).
- **Dual-angle session** (`two-videos.tsx`, `DualPlan` in `pitch-guide.tsx`): the steps, a plan
  with both phones, the two slots, "Record here" (the line-up screen opened for that position).
  No live pairing: said on the screen.
- **Capture flow**: `flow-helpers.ts` (types, limits, video helpers) and `shot-chooser.tsx`
  moved out of `capture-flow.tsx` (1,936 → 1,680 lines). The processing state machine is not
  split.

**Not verified**: real clips through the new default (none available); the limit noted in
`docs/context.md` for a back-foot stroke in a long clip when no shot is named.

## Batch 3, first part, as built (2026-11-13)

- **Six sections** (`report-view.tsx`): the Summary card, then a row of five sections
  (`SectionTabs`), none open to begin with; opening one draws it and brings it into view, tapping
  it again closes it. Evidence: the full verdict, key checks, the line, the back-foot panel, the
  evidence viewer, the delivery, the position check, ungraded observations. Training: the
  lesson, the plan, the written report. Comparison: the match with other profiles. Progress
  (new, `ProgressSection`): each measure against the batter's own baseline, changed ones first,
  in words; numbers only above the simple reading level. Technical details: how sure each part
  is, the domains, every measure, why this result, capture checks, limits, versions.
- The blocks themselves are unchanged; only their place is. The "Details" switch remains on
  the two-angle report (`angles-report.tsx`) until that folds into Comparison.
- Checked on five sample reports (accepted, another shot, unreadable, no bat, photo): every
  section opens and closes, no page errors, no control under 44 px in the section row, no
  sideways scroll; "Show me" on a measure opens Evidence at its frame.

## Batch 3, second part, as built (2026-11-13)

- **Print layout** (`components/report/print-report.tsx`; routes `/report/[id]/print` via
  `local-print.tsx`, and `/sample/[key]/print`): outside the app shell, daylight theme set
  before anything draws, A4 print styles (`globals.css`, `@media print`). The report's "PDF"
  button links to it; the jsPDF text PDF stays as "Simple PDF" (and where no print page exists).
- **Frames**: the three moments (backlift, foot down, contact; a photo's one position), each the
  kept picture cropped to the batter, the tracked body (dotted where unsure) and the line in the
  accent; a ring on the plan's own part when it is a line part out of its range
  (`line_head`/`line_shoulder`/`line_knee`), its words under the picture. Without a kept picture:
  the body drawn on paper, and it says so. Pictures are JPEG (a real clip's PDF: 317 KB).
- **Greyscale**: every state is a word or a mark ("Good:", "Fix:", "!" on out-of-range checks,
  the dashed ring).

**Not verified**: a phone's own "Save as PDF" (tested with Chromium's PDF output); the account
copy of a report (the cloud path is wired, not exercised).

## Batch 3, third part, as built (2026-11-13)

- **Landmark figures** (`components/lesson/figure.tsx`, `LandmarkFigure`): the lesson draws the
  batter as tracked, points and bones only. `figurePose` now carries each point's tracker
  confidence (`FigurePose.seen`, 0 where it placed a point by guess); a bone is drawn when both
  ends were seen (≥ 0.2), solid from 0.5, faint and dotted below; the bat only where tracked.
  The filled silhouette and its helpers are deleted (369 → 100 lines). Acceptance criterion 3's
  "nothing drawn for unseen joints" holds for the lesson (`tests/landmark-figure.test.ts`).
- The lesson's numbers use the report's everyday wording (`friendlyValue`, `friendlyRange`),
  which never shows a minus sign, and are left out at the simple reading level.
- Caveat (the lesson labels' hand lettering) is still loaded; Geist Mono still sets
  `--font-mono`. Dropping them is a separate change.

## Batch 3, fourth part, as built (2026-11-13)

- **One drawing rule** (`lib/viz.ts`: `SEEN_MIN` 0.2, `SURE_MIN` = `tracking.joint_min_conf`):
  not drawn below `SEEN_MIN`, faint and dotted below `SURE_MIN`, solid above. Used by the 2D
  evidence viewer (which drew every point before), the lesson and the print layout. The 3D view
  already leaves out points under the engine's cut-off (`buildScene`) and keeps gaps as gaps.
  Acceptance criterion 3 ("nothing drawn for unseen joints") now holds in every view.
- **Text alternative for 3D** (`SceneInWords` in `evidence-viewer.tsx`): a table, per moment of
  the shot, of which parts, bat and ball were seen. Shown under the 3D and Compare views.
- Not done, and not needed for the criterion: the viewers were not rebuilt from scratch on the
  result contract; the evidence viewer already reads it for its timeline.

## The landing batter, traced from a real clip (2026-11-13)

The owner sent their clips. The hero is now a tracing of the side-on front-foot defence
(`scripts/trace/`, `public/art/front-foot-defence.json`, `src/lib/traced-batter.ts`,
`components/landing/batter-figure.tsx`): 41 frames stored as filled shapes, fetched when the
page is idle; the contact frame is the server-drawn still. Same rules as before: nothing drawn
off-screen, in a hidden tab, while held or once left alone; stills only under reduced motion.
The caption says what it is and what Aline read on that clip. Measured (production build, phone
width, 4× slowdown): largest paint 0.20 s, blocking 130 ms, JavaScript 222 KB, all bytes
575 KB, layout shift 0. The section below is what it replaced.

## The landing batter is still not right (2026-11-12, owner's feedback)

"Still TED-Ed style… not conveying the motion of a human." Agreed: key poses with smooth
in-betweens move like a diagram. The reference is traced frame by frame from film. Plan: trace
real footage (a clip the owner sends, or a freely licensed one) into line art, per frame, and
replace `batter-art.ts`' poses with it. Blocked on the footage; see `docs/context.md`.


## Batch 3, fifth part, as built (2026-11-14)

- **Comparison section** (`compare-panel.tsx`, `side-by-side.tsx`, `lib/compare.ts`):
  - every reference says whether it is comparable ("Same camera position · n measures in
    common") or why not and what would make it so; non-comparable ones stay listed;
  - a match opens on a breakdown by part of the body (`domainsOf`: the line, timing, footwork
    and base, balance, hands and bat), each with the measures it rests on or "Not compared";
    words instead of numbers at the simple reading level; the measure table in everyday units;
  - **side by side** at three matched moments (each clip's own events), points and bones only,
    against the last attempt (same position and hand) or the generated textbook defence
    (labelled an illustration).
- **Two-angle report folded in**: each clip's Comparison shows the combined answer and each
  check (`BothAngles`, `AngleChecks` in `angles-report.tsx`); `/angles` stays, with an "Each
  check" button instead of the Details switch, which is deleted.
- Per-part scores are a presentation of the existing match, not the planned
  `aline.similarity/1` (Batch 5): no confidence per part beyond the count of measures.
- Checked: samples (accepted, no bat, another shot, back-foot), the owner's real side-on clip
  against an earlier attempt, a two-clip pair (different balls: "Not combined"); no sideways
  scroll, no page errors. Not verified: a real same-ball pair; a real phone.

## Batch 4, first part, as built (2026-11-14)

- **`present(payload, level, focus) → ReportModel`** (`src/engine/present.ts`, `aline.report-model/1`):
  pure; the analysis never reads the level or the focus. It lists only measured checks: the
  engine's own priorities first (always, whatever the focus), then the chosen focus areas
  (faults first), then the rest in the category's order. Beginner up to 7 checks, Amateur up to
  14, Professional all; the rest are "n more checks in Technical details", one tap away.
- **Category specs** carry `presentation` (`category.ts`): the measures of each focus area, the
  order of importance, the level counts (5–7, 10–14). Presentation only; the category versions
  are unchanged because no phase, policy or wording changed.
- **Report**: "Your checks" follows the analysis's saved level and focus (else the profile's),
  tags the focus checks, and names a chosen focus the clip had nothing to measure for.
- **Tests** (`tests/present.test.ts`): on every fixture asked as both defences, 60 population
  cases and the real tracks, at each level and every focus choice: only measured checks, each
  once, inside the level's count, the priorities never hidden, the payload untouched. The
  stored payload is identical on all 156 golden cases before and after.
- The words of a check still follow the reading level as before (Beginner: no numbers).

## Batch 4, second part, as built (2026-11-14)

- **Availability matrix** (`src/engine/availability.ts`): for a shot and a set-up (video or
  photo, camera position, bat, ball, frame rate, scale, depth), every measure as graded, shown
  (taken, not graded) or not available with what would make it available. The rules mirror the
  analysis (`computeMetrics`' prerequisites, `withholdAlongPitch`, `FRONTAL_UNGRADED`,
  `backFootMetrics`' view and photo rules). `tests/availability.test.ts` holds them to it: on
  every fixture asked as both defences, 60 population cases and the real tracks, no measure the
  analysis took is ever called unavailable. On the Science page ("Which measures a recording can
  give"), for four set-ups, each defence behind its own disclosure.
- **Wrist and elbow together** (`src/engine/provisional.ts`): rationale (a hypothesis for a
  coach to check), phases, landmarks, view, formula, uncertainty and what must happen before it
  is turned on. Off: no file of the analysis reads it, it is in no analysis, it adds no
  threshold (`tests/provisional.test.ts`). Shown on the Science page as "Off".
- Not done, and why: **identify without a choice inside the engine** (each category's gate
  tried, at most one accepted) would accept a back-foot defence where the front-foot result
  doesn't point to it: a new way to accept a shot, which needs real clips first (standing rules
  1 and 3). **Body measurements** are still not used: using them changes measures, which needs
  the same.

## Batch 5, first part, as built (2026-11-14)

- **`aline.similarity/1`** (`src/engine/similarity.ts`): `{ comparable, reasons[], domains, overall, match }`.
  Comparable only for the same shot, the same signature version, the same kind of camera
  position, and at least three measures in common; otherwise no score at all, only the reasons
  and what would make the two comparable. Five parts of the body (the line, timing, footwork
  and base, balance, hands and bat), each with its score and its confidence: the share of the
  part's measures both shots carry (Timing also counts the line's path). The overall score is
  the existing match, unchanged. Left-handers are compared in the signature's frame; no
  recording is flipped.
- **Provenance on every reference** (`lib/compare.ts`, `PROVENANCE`): yours, made from yours,
  generated by Aline (the textbook), shared by a player (numbers only), or a research dataset
  whose licence for use as a reference is not yet confirmed (the international batters' line,
  KU CricShot medians). Shown under each reference.
- **Your usual** (`usualSignature`): the median of the batter's earlier shots filmed the same
  way (three or more), listed first under "Your other shots": the fallback reference when no
  other is comparable.
- Replaces `domainsOf` / `notComparable` in `lib/compare.ts`; `tests/similarity.test.ts`
  (no score across views, shots, versions or with too few measures, including every pair of
  the population filmed different ways; medians; provenance).
- Open, for the owner: the international batters' line is derived from a research dataset
  whose licence for use as a reference hasn't been checked (section 10). It stays, labelled so.

## Batch 5, second part, as built (2026-11-14)

- **Reference tables** (`supabase/migrations/20261114000100_reference_library.sql`, applied):
  `reference_athletes` (generated, coach model, licensed athlete), `reference_shots` (a
  signature, its source, rights status, permitted uses, licence record, expiry, visibility) and
  `reference_assets` (pictures, pose tracks; their own rights). Row-level security: a shot is
  readable only when public and its rights are granted, unexpired and permit comparison; an
  athlete only with a readable shot; an asset only with its own rights to show pictures and a
  readable shot. Granted rights need a licence record. Only site admins write. Checked on a
  local Postgres as anon, a player and an admin, including expiry, revocation and an asset whose
  shot isn't readable (`scripts/db/check-rls.sh`, `reference-rls.sql`); on production as anon:
  0 rows, no write access. The tables start empty.
- **Library page** (`/library`, `components/library/library-page.tsx`; in the menu): yours
  (your usual per camera position), made by Aline and from research, licensed references (from
  the tables; "None yet", or "couldn't be reached" after 8 s), each with what it covers, how many
  measures it carries and its provenance. The report's Comparison links to it and lists library
  references beside the built-in ones, with their recorded rights.
- Not done: overlays and the PDF with a reference (no reference carries a pose track or picture
  yet); adding references (an admin tool) waits on the first licence (decision 8).

## Batch 5, third part, as built (2026-11-14)

- **Record a permission** (`/library/manage`, `components/library/manage-references.tsx`; a
  button on `/library` for site admins only): a player's or a coach's reference with its
  permission. What (numbers, pictures), where (comparisons in the app, the PDF), how long (a
  date or "no end date"), and the signed agreement. Unsigned, it is saved and shown to no one;
  signed, it is public and in the library at once. The shot is one of the admin's own analyses
  on the device (the player's clip analysed in Aline: its numbers are shared, never the video).
  Recorded references are listed with their state (in the library, waiting, ended, withdrawn)
  and can be withdrawn, which hides them for everyone at once.
- Checks: the database refuses anyone but a site admin (local check) and accepts an admin's
  write on production (inside a transaction, rolled back); the form tested in a browser with
  the network faked as an admin: every required field, the licence asked only when signed, the
  rows it sends (status, uses, expiry, visibility), withdrawal.

## Batch 6, first part, as built (2026-11-14)

- **Tables** (`supabase/migrations/20261114000200_coach_workspace.sql`, applied): `squads`,
  `squad_members`, `coach_assessments` (whether the coach agrees with Aline's result, the main
  focus, notes, reviewed), `assignments` (focus, drill, retest by, an optional library
  reference, status). A coach reads and writes only for players linked to them who consented to
  share (`private.can_view`); a coach can't touch `analyses`, so Aline's result never changes. A
  player reads what their coaches wrote and may only mark an assignment done (a trigger refuses
  any other change). Every insert, change and removal writes the audit log, readable by the
  coach and the player concerned.
- **Checked** on a local Postgres with the real core schema (`scripts/db/check-rls.sh`,
  `coach-rls.sql`): an unlinked player can't be added, assessed or assigned; another coach sees
  nothing; a coach's update of an analysis changes no row and its result hash is unchanged; the
  player marks done but can't change the drill or write an assessment; the audit rows are there;
  after the link is revoked the coach can't assign. A run with the "linked players only" rule
  removed fails, as it should.
- **Coach page** (`components/coach/coach-page.tsx`, `src/lib/coach.ts`): review queue in that
  order with a squad filter; per shot, "your view of Aline's result" (agree, disagree, not sure),
  the main thing to work on, notes, "Save and mark reviewed"; assign a drill and a retest date;
  assignments with cancel; squads (add, add or remove linked players); invite codes; history in
  words; "Export my assessments and assignments" (CSV, every cell quoted, formulas neutralised,
  Aline's result in words).
- **Player** (`components/coach/coach-feedback.tsx`, in the report of an analysis saved to the
  account): "From your coach", labelled as the coach's own view, Aline's result unchanged; the
  assignment with "Mark done".
- Browser checks with the network faked as a coach and as a player (this session can't reach
  Supabase): queue order, every write's rows, the export, the player's view and "Mark done".
- **Open: minors** (decision 13). Today a player under 18 can link a coach with an invite code
  like anyone else; the plan asks for a guardian's consent first, and legal sign-off on how.

## Batch 6, second part, as built (2026-11-14)

- **Players under 18** (decision 13, the owner's answer: "Ask a parent first";
  `supabase/migrations/20261114000300_guardian_consent.sql`, applied): a player whose profile
  is under 18 can't link a coach (`redeem_coach_invite` refuses with
  `guardian_consent_required`), and a linked coach sees nothing of theirs (`private.can_view`),
  until a 'guardian' consent is recorded; withdrawing it hides their reports from coaches at
  once. Profile: under 18, "A parent or guardian agreed to me sharing my reports with this
  coach" must be ticked before "Link coach", and the agreement can be withdrawn from the list
  of consents. No account was affected when it went live (no under-18 profiles or links).
- Checked locally (`scripts/db/guardian-rls.sql`): refused without, allowed with, hidden again
  after withdrawal, including an assessment; in a browser with the network faked: the order of
  the writes (under 18 on the account, the agreement, then the link). Legal advice for the
  markets served is still to be taken.

## Batch 7, as built (2026-11-14)

- **Decision 11**, the owner's answer: "Pass-through only". Messages go over a Supabase Realtime
  broadcast channel named after the code, which passes them and stores none. No table, no row.
- **Pairing** (`/check/pair`, `components/capture/dual/pair-session.tsx`; linked from the
  dual-angle screen): the first phone starts a pairing and shows a six-letter code (no 0, O, 1,
  I or L); the second joins with it. Each says where it films (side-on, or from the bowler's
  end). The first phone accepts one second phone; both show the same two-digit check number (from
  both phones' own ids), so a stranger with a guessed code is refused; from then on only the
  paired phone is heard. Two phones in the same place can't be paired.
- **Clock** (`clockOffset` in `src/lib/pair.ts`): ping and pong between the phones; the quickest
  round trip gives the other phone's clock and how sure it is (half that trip), shown in words
  ("in time with each other within a tenth of a second"; never milliseconds).
- **Countdown**: the first phone taps Start; both count down five seconds to "Record now" at
  the same moment (each on its own clock, corrected by the offset). Each phone records with its
  camera app and checks its own clip in Aline; the pairing stays open for 30 minutes.
- **The second phone's result** (`resultMessage`, `readResult`): Aline's result and the
  tracked body points, cut into pieces under 50 KB. Only the declared parts: a message with
  anything else (a video, pictures) is refused unread. Never video or pictures.
- **Same ball** (`src/lib/pair-decide.ts`): the first phone puts the two together only when the
  two clips come from two different places and the batter's movement lines up in both (the
  same check the two-video option uses, `sameBallTwoVideos`, its thresholds unchanged);
  otherwise both stay separate reports and the reason is said. Never paired silently.
- **A phone dropping out**: shown at once ("can come back with the same code"); a reloaded
  phone rejoins by itself; sending again replaces, never duplicates.
- **Checked**: `tests/pair.test.ts` (codes, check number, clock, pieces, declared parts only;
  on generated movement: one ball from two places is put together, two clips from one place
  and two different balls are not); in a browser, two tabs as two phones over a local channel
  (`?transport=local`): check numbers, sync, countdowns within a second of each other, rejoin
  after reload, both refusals, and what the second phone sent (hello, ping, pong, pieces).
- **Not verified**: two real phones over the live connection (this session can't reach
  Supabase), a real same-ball pair from two phones.

### Two phones, rebuilt (2026-12-26)

The owner: "I have asked you test every flow. How come this got missed?" What was true above and isn't any more:

- **What a phone knows is one pure machine** (`src/lib/pair-state.ts`): nothing is said only once; every beat carries where the
  phone is (which ball, when to record, what came of the result), so a lost message is made good by the next.
  `tests/pair-state.test.ts` runs two of them against each other over a slow, lossy connection, with phones locked and reloaded.
- **The connection** (`pair-channel.ts`) is made again from the start at the first sign of trouble; `pair-live.ts` joins the two to
  the page, `pair-kept.ts` keeps the pairing in the tab. The screen stays on while a phone waits (`awake.ts`).
- **Joining**: the code, or "Send a link instead". The second phone takes the place the first didn't. A wrong code, a "no", a third
  phone and another version of Aline each say so and what to do.
- **After filming**: "Check my clip" opens the check and comes back by itself with the clip chosen. The place a phone said it
  stands settles the camera position only when the picture doesn't clearly say (`viewFor`).
- **Same ball**: the movement or the sound must line up (`pairOutcome`, the two-video option's check, no limit changed). The second
  phone sends its clip's sound as how sharply it rose, a hundred numbers a second: it can't be played back.
- **Checked**: `npm run check:pair` (in CI): two browsers over a stand-in that speaks the live connection's protocol
  (`scripts/checks/realtime.mjs`) and cuts a phone off, puts it to sleep and loses messages. And by hand, drawn films with sound
  uploaded on both phones: two balls filmed from two places joined, two different balls refused.
- **Not verified**: two real phones over the live connection. Without sound, drawn films seen from the bowler's end don't line up by
  movement (0.07 to 0.94; two different balls reach 0.73), so such a pair stays two reports; the owner's own pair read 0.98.

## Batch 8, hardening, as built (2026-11-14)

The owner: "Start and finish". Measured on the production build, phone width (390 px), 4× CPU
slowdown (`measure.mjs`, two runs; blocking time varies by about ±100 ms between runs).

| | Before (section 1, or before this batch) | After |
|---|---|---|
| `/check` on arrival: bytes | 9.9 MB | 0.6 MB (the pose models load on the first tap or key; since 2026-12-25 only when a picker opens or a file is dropped: a stray touch used to cost 20 MB) |
| `/check` blocking time | 1,977 ms (2,353 ms before this batch) | 135–250 ms (target ≤ 600) |
| Layout shift, every page | up to 0.076 | 0 on all 18 pages |
| Controls under 44 px | 4–27 per page | 0, except one link inside a sentence on `/check` |
| `/science` height | 32,782 px | 8,984 px (measures, thresholds, provisional measures, fixtures behind "+") |
| `/guide` height | 10,527 px | 5,491 px (tapping steps and the back-foot guide behind "+"; `#back-foot` opens it) |
| Accessibility faults (axe-core 4.10, 15 pages, dark and daylight, every section opened) | 4 kinds, 10 places | 0 |
| Font files | Archivo, Geist, Geist Mono, Caveat | Archivo, Geist (system monospace) |
| Broken internal links | — | 0 of 38 |

- **Rule-keeping**: no backdrop blur on the header and tab bar, no shadows left (evidence tabs,
  trend tooltip); the first-design intro on `/home` deleted; `/home` says "Check your shot".
- **Accessibility fixes**: heading order in the report (Technical details opens on an h2; the
  domain cards are h3), the baseline progress bar named, the library's empty states outside
  their lists, wide tables on the Science page reachable by keyboard.
- **Security review** (Supabase advisors): nothing new. The remaining warnings are deliberate:
  the visitor log's functions (`record_visit`, `visits_overview`, `visits_full` with its key),
  `is_site_admin` and `redeem_coach_invite` are callable by design and check their own inputs.
  Leaked-password protection is off: a switch in the Supabase dashboard (Auth), for the owner.
  Performance: three foreign keys without an index, added
  (`20261114000400_foreign_key_indexes.sql`, applied).
- **Rollback rehearsed**: the app: Vercel → the previous production deployment → Promote, or
  `NEXT_PUBLIC_UI=1` (built and opened: the first design, no page errors). The database:
  `supabase/rollback/*.down.sql` undo Batches 5–7, newest first, with what each loses
  (`supabase/rollback/README.md`); `scripts/db/check-rls.sh --rollback` applies everything, runs
  the access checks, rolls back, checks what is left (`rollback-check.sql`: core tables and rows
  kept, the core sharing rule as before), then applies them again. Passed locally.
- **Unchanged**: no file under `src/engine`; 526 tests pass; a real clip gives the same verdicts
  (front-foot and back-foot) as before the model-loading change.

**Not verified**: real phones (two-phone pairing over the live connection, the camera line-up's
camera and level, Save as PDF), Safari and Firefox, a screen reader's speech.

## Review against this plan, and the screen map (2026-11-16)

The owner: "review and correct them if any gaps or inconsistencies are present w.r.t. the plan
laid", and a `/design` page with a screen map of every flow and a PDF to download.

**Found and corrected**

| Where | What was wrong | Now |
|---|---|---|
| Landing, "For players / For coaches" | Said reference comparison, squads, assignments and exports were "in development" (they shipped in Batches 5 and 6) | Says what they do |
| `/design-system` (planned for Batch 1, never done) | Still the first design: gold, lime and cyan swatches, Inter, IBM Plex Mono | The real tokens in both themes, type, actions; links to `/design` |
| `/privacy` (planned for Batch 1) | Said a clip could be uploaded and was deleted after 14 days: nothing in the app uploads video. Nothing about coach notes, two phones or references. "Under 18" claimed more than is enforced | Says the video is never uploaded; rows for a coach's notes, two phones (passed through, stored nowhere) and references; the under-18 rule as built |
| Profile | A "Delete uploaded raw video after" setting for uploads that cannot happen; two fields both called "Level"; an under-18 note that claimed a gate on saving | The setting removed (the column stays); "Where you play"; the note as built |
| `/home` (section 3: "what to do next, last result, progress at a glance") | Only a headline and two videos | `HomeNext`: the last result in its own first sentence, the one fix, shots checked and confirmed; one fixed height, so nothing moves |
| Section 7 terms | "Check back-foot defence" in the guide; report links to `/analyse`; "Match compares…"; "synthetic fixture tracks" and "expects:" on the samples page | "Check your shot"; `/check`; "Movement similarity compares…"; plain words |
| Section 3 addresses | `/how-it-works`, `/settings`, `/levels`, `/players`, `/coaches` did not exist | Each redirects to the page that does that job |
| Report, Training | A drill step already passed was dimmed to 60%: its small text fell to 3.5:1 (found by the accessibility check once the design-system page was added to it) | Not dimmed; it already says "(already past this)" |
| `CLAUDE.md`, rule 8 | Said wording follows age | Level decides (decision 3) |
| Status table above | Batches 4 and 5 "In progress" | What shipped, and exactly what each still waits on |

**Still open, and why** (none can be closed by more building alone): identify-without-choice in
the engine, body measurements used, ranges fitted to players (labelled real clips); a licensed
reference and overlays (a signed permission); the capture flow's processing steps as separate
components (a refactor of 1,680 lines with no change a batter would see: not done without real
clips to prove nothing moved); `/science` in the new voice (three out-of-date statements were corrected:
acceptance from the body alone, seven domains, no need to name the shot; its tone is still the
older one); real phones, Safari, a screen reader.

**The screen map** (`/design`, in the menu as "Screens and flows")

- 10 flows and 51 screens (`src/lib/screen-map.ts`; 9 and 46 when first shipped, "Make your own model" added the same day with docs/14): each flow a lane of phone screens strung on
  one orange line, numbered in the order they are met; a lane scrolls sideways inside itself.
  Tapping a screen opens it larger with what each thing on it does, previous and next within the
  flow, and "Open this page". The pictures are captures of the app on generated examples and
  made-up test accounts (`scripts/design/capture.mjs`, `capture-accounts.mjs`); the coaching
  video's thumbnail is blocked, so no third-party picture is in them.
- **The document to download** (`public/design/aline-design.pdf`, 20 A4 landscape slides, 3.3 MB):
  what Aline is and who it is for, the rules every screen follows, the map, every flow with its
  screens and what each does, how an answer is made, what is kept and where, what is true today.
  It is `/design/print` printed (`scripts/design/pdf.mjs`), from the same data as the page.
- `tests/screen-map.test.ts`: every step names a screen, every screen has its picture and is in
  a flow, "Open this page" goes to a real page, the PDF is there.
- Checked: phone and desktop, both themes; no sideways page scroll, no control under 44 px, no
  page errors, no accessibility faults (axe) on `/design` and `/design-system`; layout shift 0.
- **The two references the owner named could not be opened** from the session (network policy):
  the page and the document follow the brief's words ("screen map of every flow", "concise
  explanation to the detail"), not a reading of those sites.

### A stricter page check, and what it found (2026-11-16)

Batch 8's "0 accessibility faults" and "0 controls under 44 px" were true of each page as it
opens. They were **not** true inside a report's sections, which the check of that day did not
open. `scripts/checks/pages.mjs` (`npm run check:pages`, now in CI) opens every section on 22
pages in both themes. It found, and this change fixed:

| In | What |
|---|---|
| Evidence viewer | Play, speed, frame steps, zoom and the photo arrows at 36–40 px |
| Evidence, the line and the back-foot panel | "See this frame" at 20 px; a check row at 40 px |
| Evidence, the delivery | The bounce marker: a 12 px button inside a picture (nested control) |
| Evidence, timing | Milliseconds and signed numbers in the text and on the chart's axis (standing rule 8): now seconds, with "before" and "after" |
| Training | "Rewrite for" buttons at 36 px; the lesson's sideways strip not reachable by keyboard |
| Comparison | Empty states as paragraphs inside a list |
| Technical details | Two disclosures at 36 px |

After: "No problems." on all 22 pages. `tests/standards.test.ts` keeps the page list, the
screen map and the Map in step with the app, and forbids milliseconds on report screens.

The check's first run on CI found one more, which a sandbox could not: the Visitors page's
table (drawn only when the database answers) had an empty column heading. Fixed, and the check
now gives database-backed pages one sample answer on every machine instead of calling the live
database, so it reads the same everywhere and writes no test visits.

## Short on the page (2026-11-17)

The owner: "the site is text heavy… replace it with long press action on shorter version of it
to get the complete text… keep it simple". `Hold` (`components/common/hold.tsx`): the page shows
a short version; a long press (or a click, or Enter) opens the full text in one sheet. Words on
arrival across all pages: 8,164 → about 4,500; no paragraph of 30 words or more on any page as
it opens (print layouts excepted), held by `check:pages`. Inside the report, section intros,
drill details, "why it matters" and each measure's explanation moved behind a long press.
Not verified on a real phone's touch screen.

## Every age, and less of everything (2026-12-25)

The owner: "the site feels info heavy, try to remove the noise… same app should feel applicable for
all age groups… test all flows where 1000 users at once come… perform alike a real world example
already out there in other countries… the premiumness, the elegance", then "functioning should be
smooth for any device", then of a preview: "I see too much dissection. It should be based on age
group so visual feed is appropriate".

### Who sees what (`src/lib/age-view.ts`)

The analysis never knows the age; the stored result is the same for everyone.

| | Under 13 | 13 to 18, or no age given | Adults |
|---|---|---|---|
| The picture | The batter, a ring on the one thing to fix, an arrow | The same, with the orange line; the bat's path to switch on | The same calm picture; points, balance and path to switch on |
| The batter | Their own clip or its kept stills; without one, a batter in kit posed from their own tracked joints | same | same |
| Moments | Backlift, foot down, contact | The same | Every one found, and how sure |
| Checks | None listed | Up to seven, in words | With the number and what to aim for |
| Practice | One drill, "You" beside "Try this" | And the steps to match speed | And why, with numbers |
| Rows | See your shot; Practise this | Evidence, Training, Comparison, Progress, Technical details | The same, with more inside |
| On paper | One page | Two | Two or three, with numbers |
| Progress | A tick or a mark for each shot | A line for each measure | And every number |

"Who is this for?" on a report changes it there; a coach reads a player's report as an adult does.
What replaced: overlays of points, bones and angles drawn over every picture for everyone.

### Less of everything

Words, controls and phone-screens of height on arrival, all pages together, counted the same way
before and after: 5,978 → 3,238 words, 440 → 252 controls, 77 → 48 screens. In the report (an adult's
view, the row opened): Evidence 655 → 330 words, Training 972 → 132, Comparison 202 → 73, Progress
233 → 47, Technical details 1,277 → 66 with the rest in closed rows; under 13 a whole report is under
200 words with everything open. One orange button a screen. Four kinds of box, tab and disclosure
became two (`Fold`, `Pills`), and "hold to read more" also opens on a tap: nothing needed is behind a
hidden gesture.

### The first words at once

The fade meant for moving between pages also held back the first page someone opened, on every page.
It no longer does (`src/app/template.tsx`). The build that was live and this one, measured one after the
other, twice (`TIMING=1 npm run check:pages`: phone width, processor slowed four times):

| Page | Largest words shown, before | Now | Blocking now | Downloaded, before → now |
|---|---|---|---|---|
| Landing | 0.50–0.56 s (first words) | 0.15–0.19 s | 40–110 ms | 487 → 432 KB |
| Home | 0.89–1.29 s | 0.17–0.19 s | 400–470 ms | 778 → 631 KB |
| Check your shot | 0.48–0.59 s | 0.14–0.15 s | about 105 ms | 812 → 673 KB |
| A sample report | 0.26–0.54 s | 0.22–0.27 s | 315–390 ms | 1,064 → 1,019 KB |
| Guide | 1.02–1.10 s | 0.14–0.20 s | 80–120 ms | 1,073 → 533 KB |
| Science | 0.62–0.74 s | 0.16–0.18 s | 65–110 ms | 597 → 565 KB |

Nothing moves while a page loads, now also measured with ten shots and a model on the device: the
library (0.075), the models (0.058) and the pairing page (0.061) had their lower half pushed down as
the device was read; it now comes with what is above it. The one left is a sample report for an adult
who has set their age (0.025: their sentence with the number in it is a line longer).

### Learned from products of this kind elsewhere

Read about, not copied: Mustard (baseball, US: [Baseball America](https://baseballamerica.com/?p=43342),
[App Store](https://apps.apple.com/app/id1526812408)), Fulltrack AI (cricket, Australia:
[App Store](https://apps.apple.com/gb/app/fulltrack-ai/id1568524044)), SwingVision (tennis, US:
[App Store](https://apps.apple.com/app/id989461317)), Sportsbox AI (golf, US:
[review](https://golflink.com/equipment/sportsbox-ai-review)), OnForm (coaching video, US:
[App Store](https://apps.apple.com/us/app/id1490334045)); on hidden gestures,
[Nielsen Norman Group](https://www.nngroup.com/articles/3d-touch/). What they share, and what is
here now: one obvious thing to do; no account before the first answer; the app decides (which shot,
which batter, which camera) and lets a person correct it; the answer as a short card (what it was, what
was good, one fix, one drill) before any number; something to send to a parent or a friend; numbers
for whoever goes looking.

### A result to send

"Share" on a batter's own report makes a picture on the device (the drawn batter, the answer's lines,
the site's address) and hands it to the phone's own share sheet, or saves it, or copies the words. No
photo, video or name is in it; Aline keeps no copy (`result-card.ts`, `share-result.tsx`).

### 1,000 people at once

The analysis runs on each person's own device, so what they share is pages, files, four small calls
and the database. Tried on a local copy of each (not on the live site):

| | Tried | Result |
|---|---|---|
| The site (`npm run check:load`) | 1,000 people arriving within one second, each opening six pages with their files, a visit logged, a written report asked for; one server process on four shared cores, no CDN | 31,100 requests, none failed or refused; memory 207 → 344 MB. Half the pages within 0.05 s, 95% within 19 s (that one process working through the queue: live, Vercel's CDN serves these pages) |
| The database (`node scripts/db/load.mjs`) | The app's own calls with 1,000 players' and 100 coaches' data, ten connections, all 1,000 at the same instant | The last person waits 2.5 s at most (a coach writing); opening a saved report 0.5 s, saving a shot 1.0 s |

Found by it and fixed: a coach's workspace took 104 ms a call and would have kept the last of 1,000
waiting 10 s, because the sharing rule was worked out for every row (`private.can_view`); it is now
worked out once a request (`private.viewable()`, the same answer for every pair of people:
`scripts/db/viewable-check.sql`). "Download my data" stopped at 1,000 rows (`readAll`,
`src/lib/supabase/rows.ts`).

**What the code can't change** (Vercel's and Supabase's free plans): the site pauses for the month
after 100 GB or a million requests ([Vercel's limits](https://vercel.com/docs/limits/fair-use-guidelines));
a first check downloads about 20 MB of pose model, once a year, so about 5,000 new people a month; 200
live connections, so about 100 pairs of phones pairing at once
([Supabase's limits](https://supabase.com/docs/guides/realtime/limits)); two sign-in emails an hour
until the owner sets up a mail sender.

### Every device

`npm run check:browsers` opens every page at six sizes (a phone's page zoomed to twice its size, small
phone, phone, phone on its side, tablet, laptop) and walks ten flows, a clip from upload to its answer
among them, that one on a zoomed page too, in Chrome's, Safari's (WebKit) and Firefox's engines. Found by it and fixed: Safari can't run the body models off the page
(they now run on it); a Safari private window refuses pictures (reports are kept without them); a
browser that keeps nothing says so on the report; grey system dropdowns, focus and edges in Safari
and in Windows' contrast themes; words cut or colliding when letters are set twice as large. A
browser too old for the app says so in plain words instead of breaking. CI runs it on every push, one
job for each engine.

**A check that couldn't see (2026-12-26).** `check:pages` compared a page's width with `innerWidth`, and on
a phone the browser zooms out to fit a page that is too wide, so `innerWidth` grows with it: sideways
scrolling could never fail it, and "letters at twice their size: checked" was not true. It measures the
page's own width now, on a 320 px phone too. At the usual size nothing had been missed but a shot or
a model with one long word for a name (a shot starts out named after its video file: `VID_20261226_…`),
which pushed the report, its printed page and the list of models sideways, and the camera angle off
the screen. With large letters the landing's headline and buttons, Home, the back-foot sample and the
design page ran off the side, and the landing took the layout of a phone on its side. All fixed; a
coach's page with long names too (tried by hand, not in the check). The check also asks now that
"Check your shot" is on the first screen of the landing and Home, upright or on its side.

It still only looked at each page as it opens, as an adult. Going through every section at every age, and
the whole of "Check your shot" by hand, found more, all with letters twice the size or the page zoomed to
twice its size (an iPhone's "aA", Chrome's zoom): the shot viewer's buttons off the side, a child's ticks
running over, names cut in Your shots, the model editor and a coach's form too wide, "Reading your shot"
and each marking step squeezed into a sliver beside a picture, "Change" cut off, the pairing code broken
over two lines, headlines breaking inside a word, and the bottom bar's names lying over each other. All
fixed, and both browser checks now ask for it (`scripts/checks/crowded.mjs`): words cut short, cut
through, off the side, over other words or broken in two, and anything a finger can't press.

**Not verified**: real devices. Engines are not iPhones: an iPhone's camera, share sheet, status bar
and memory, and a screen reader's speech, were not tried. The load was tried on copies, not on the
live site. No real clip was in the session: the clip uploaded in the checks is a drawn one, and the
engine's one change is in docs/12 ("Engine 0.9.1").
