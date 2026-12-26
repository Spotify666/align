# 07 · Design system

Rewritten 2026-12-25. Live, with every piece to try: `/design-system`. Source: `src/app/globals.css`
under `:root[data-ui="2"]`. Why it looks like this: docs/13, sections 4 and 16.

## Themes

Dark by default; daylight for outdoors and paper, chosen in the menu and remembered
(`src/lib/theme.ts`, applied before the first paint). The picture stage stays dark in both.

## Colour

| Token | Dark | Use |
|---|---|---|
| `bg` | #050505 | The page |
| `surface`, `raised` | #121212, #1a1a1a | Sheets; controls |
| `fg` | #f4f1e8 | Text |
| `fg-muted`, `fg-subtle` | #c9c5bb, #a9a59d | Second and third text |
| `brand` | #ff6a00 | The line, the moment looked at, the one main button; never a surface |
| `ok`, `bad`, `warn` | | State, always with a word or a mark |

Every text pair is at least 4.5:1 and every control's edge at least 3:1, in both themes
(`tests/design-tokens.test.ts`). Windows' contrast themes keep what is chosen and what is focused.

## Type

Archivo for headlines, Geist for text, its own even figures for numbers. Sentence case.

## Pieces (`components/common`)

| Piece | For |
|---|---|
| `Fold` | One closed row: a name, a few words on what is inside, the rest when asked |
| `Pills` | One choice out of a few |
| `Hold` | A short line whose full text opens in the sheet, on a tap or a long press |
| `MomentLine` | The shot's moments on one line; `Scrub` for any frame |
| `AskFirst` | A second question before something can't be undone |
| `.btn` (`-primary`, `-ghost`, `-quiet`, `-lg`), `.field`, `.panel`, `.stage`, `.hold-sheet` | Buttons, boxes to fill, the frame round a picture, the sheet |

A new pattern for a job one of these does is a defect. Rows between thin rules, not boxes in boxes.

## Sizes

Phone first, from 320 px; `wide:` from a laptop or a phone on its side; `low:` for a phone on its side;
`big:` for a phone whose owner set large letters or zoomed the page, where what sits side by side goes one
under another. Every control is at least 44 px. Text at twice its size wraps and is never cut, on a 320 px
phone too, nor on a page zoomed to twice its size (`check:pages`: every section, for every age). A headline
stops growing where its longest word still fits across (`--text-title` and the larger sizes, `globals.css`);
icons grow with the letters to half as big again; the bottom bar is sized by the screen, so its five names
always fit side by side. A name someone typed can be one long word: it breaks (`overflow-wrap` on the body;
`wrap-anywhere` on a control that carries a name), and no page scrolls sideways.

## Movement

Only what a person moves, plus one still-first figure on the landing and one on Home. Nothing draws
off-screen, in a hidden tab, once left alone, or when less movement is asked for.
