# 06 · Content and voice

Rewritten 2026-12-25 to what the app does. The analysis's own stored sentences are older and stay as
they are; the report words them for the reader (`src/engine/summary.ts`, `src/lib/display-text.ts`).

## Principles

- **Plain and specific.** "Get your head over your front foot", not "suboptimal head position".
- **For the age it is for.** Under 13: words only, never a number. 13 to 18: words, numbers where they
  ask. Adults: the number and what to aim for beside the fix.
- **Short.** One thought a line; the rest behind a row the reader opens. No paragraph of 30 words on
  arrival (`check:pages`).
- **Shot words.** "Front-foot defence" or "shot"; "ball" for the ball bowled.
- **Honest about limits.** "Aline can't tell", "not measured", "a made-up example", said where it applies.
- **One thing to fix**, a phrase to remember, one drill with when it is done.
- **No medical language.** Never "injury", "diagnosis" or "risk".
- **No em dashes, no middle dots joining facts, no capitals for labels** (`tests/display-text.test.ts`
  holds the first).

## The answer

| Result | First line |
|---|---|
| Confirmed | "This is a front-foot defence." |
| Another shot | "This is not a front-foot defence." then what it looks like |
| Can't tell | "Aline can't tell if this is a front-foot defence." then what to change |
| Couldn't be read | "Aline couldn't read this video." then what to change |

Its lines are named Good, Fix, Remember, Next.

## Numbers

Everyday units: a share of your height or centimetres, degrees, seconds. Which way, in words ("behind",
"ahead"): never a minus sign, never milliseconds on a report. The number shown is the one stored.

## Buttons

Verbs that say what happens, the same name through a flow: "Check your shot", "See your drill",
"Download PDF", "Answer this shot". One orange button a screen.
