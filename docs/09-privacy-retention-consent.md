# 09 · Privacy, retention and consent

Brought up to date 2026-12-25; the same for readers: `/privacy`.

## Default: nothing leaves the phone

Video is read, tracked and analysed in the browser, and nothing in the app can upload one. Reports, tracks and keyframes live in IndexedDB on the device, profile and shot models in its local storage. No account is needed.

## Optional cloud save (signed in)

| Data | Where | Retention |
|---|---|---|
| Analysis payload, metrics, report | Postgres (Mumbai), RLS | until deleted |
| Binary tracks (~20 KB) | private `tracks` bucket | until deleted |
| Evidence keyframes (WebP) | private `evidence` bucket | until deleted |
| A shot's numbers, shared for others to compare with (opt-in, under a name the batter chooses) | `shot_profiles` | until the batter takes it back |
| A coach's view, notes and drills | `coach_assessments`, `annotations`, `assignments`; that coach and the player only | until deleted; changes stay in `audit_log` |

The first plan's `raw-video` bucket and its daily purge still exist and hold nothing: no screen uploads to them.

## Without an account

| Data | Where | Retention |
|---|---|---|
| A visit (IP, rough place, device, pages, what was tried and its result; never media, file names or typed text) | `visits`; only totals are public | 180 days, removed by a daily job (`visits-forget`, 2026-12-25) |
| Two phones, one ball (code, clocks, the second phone's numbers and body points) | Passed through a Realtime channel | Never stored |
| A shared result (a drawing and the answer's words) | Made on the device, sent by the batter | Aline keeps no copy |

## Consent

Append-only `consents` table records:

- `video_processing` (on-device analysis)
- `cloud_storage`
- `coach_sharing`
- `model_training` (research use; off by default)
- `guardian` (parent or guardian confirmation)

Each consent carries a policy version (`privacy-2026-10`). Withdrawing coach sharing hides data from the coach immediately, because RLS checks current consent on every read.

## Under-18s

The age group is asked without a birth date. Under 18, the batter ticks that a parent or guardian agreed before a shot is checked; a coach can't be linked, and sees nothing, until a `guardian` consent is recorded, and withdrawing it hides everything from coaches at once (the database enforces it). Legal advice for the markets served is still to be taken.

## User controls

- Export: PDF per report; "Download my data" for everything in the account.
- Delete one analysis: removes it from the device and, if saved, its rows and storage objects from the account.
- Delete account: the `account-delete` edge function removes all rows, objects and the auth user.

## Security

- Private buckets with size and type limits.
- Payloads are immutable (trigger).
- Audit triggers on consent and coach-link changes.
- Registry rows are written by migrations only.
- The LLM route receives a compact payload: no video, no name.
