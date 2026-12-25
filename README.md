# Aline

Cricket shot analysis that says which shot was played before it grades it. Today it grades the
front-foot defence and the back-foot defence, from a phone video or photos, on the device. (The
repository and its storage keys keep the first name, "align".)

Live: https://alynn.vercel.app and https://align-lab.vercel.app

## How it works

1. Film one shot, from the side or from the bowler's end, or upload a clip.
2. Aline finds the shot, the batter and the camera's position by itself; any of them can be corrected.
3. It says which shot it was, or that it can't tell. Only a confirmed defence is measured.
4. The answer: what was good, the one thing to fix, a phrase to remember and a drill, drawn and
   worded for the batter's age. Everything behind it is there to open.

The video is read in the browser and never uploaded.

## Develop

```bash
npm ci
npm run dev             # http://localhost:3000
npm run check           # lint, types, unit tests
npm run build           # fetches the MediaPipe files, then builds
npm run check:pages     # every page, both themes, every section, each age (after a build)
npm run check:browsers  # pages and flows in Chrome's, Safari's and Firefox's engines
npm run check:load      # 1,000 people arriving at once
```

One clip end to end: `node tests/e2e/capture-flow.mjs http://localhost:3000 clip.mp4 out/e2e`

Optional env: `ANTHROPIC_API_KEY` lets a report be rewritten in other words. The Supabase address and
publishable key have public defaults in `src/lib/supabase/config.ts`.

A change to a threshold or a measure (`src/engine/registry.ts`) needs its registry published with a
migration: `node scripts/registry-sql.mjs`. A test enforces this.

## Where to read

Start with `CLAUDE.md` (what the owner expects, and a map of the code), then `docs/context.md` (what
was asked, in the owner's words, and what was done). Each part has its own page in `docs/`.
