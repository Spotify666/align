# 05 · Sitemap and flows

Rewritten 2026-12-25. The same thing in pictures, always today's: `/design` (`src/lib/screen-map.ts`).

## Sitemap

| Route | Purpose |
|---|---|
| `/` | What Aline is, one action, a real answer |
| `/home` | Check your shot, the last one's fix, what the line is |
| `/check` | Film, upload or check photos; `/analyse` still opens it |
| `/check/pair` | Two phones, one ball |
| `/report/[id]`, `/report/[id]/print` | A report from this device, or from the account when signed in; the same on paper |
| `/angles` | One ball from two angles |
| `/sample`, `/sample/[key]` | Every kind of answer, on made-up batters |
| `/sessions` | Your shots |
| `/progress` | What moved, measure by measure |
| `/profile` | The batter, the account, a coach, your data |
| `/library`, `/library/manage` | What a shot can be set beside; recording a permission (admins) |
| `/models`, `/models/edit`, `/models/motion` | Your own picture of a correct shot; whole shots in motion |
| `/coach` | A coach's players and their shots |
| `/guide`, `/science`, `/privacy` | How to film, how it is measured, what is kept |
| `/design`, `/design-system`, `/visitors` | Every screen; the pieces they are made of; how many people came |
| `/signin`, `/auth/callback` | Sign-in by email link |

Also redirects: `/how-it-works`, `/settings`, `/levels`, `/players`, `/coaches`.

## Checking a shot

**First time only**: which way they bat, their age (optional), and yes to reading the video on the device.

**Add**: record, upload one video, or open "Other ways" (photos, a camera guide, two angles of one ball).

**Then by itself**, shown as a list, each step with what was decided:

| Step | What Aline decides | To correct it |
|---|---|---|
| Reading the video | size, real frame rate, format | |
| Finding the shot | the clearest shot in it; cuts, replays and close-ups skipped | "Change": pick the shot |
| Finding the batter | the person batting | "Change": tap the batter (when there are several people) |
| Camera position | side-on, bowler's end or behind | "Change": pick it |
| Checking the recording | good enough or not; the next-best shot is tried by itself, up to three | Only on failure: what to change |
| Following the body | every frame of the shot, through pans and zooms | |
| Building the report | the engine, a few stills, saved on the device | |

**From the report, when the ball or bat wasn't seen**: "Add ball and bat", in a few pictures, while the
clip is still open.

## Reading a report

The answer (at most five plain lines) and one button; then closed rows, by age (docs/13, "Every age"):
under 13 "See your shot" and "Practise this"; everyone else Evidence, Training, Comparison, Progress,
Technical details.
