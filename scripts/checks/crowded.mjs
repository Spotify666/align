// What a page does that hasn't the room for its words, as it stands. For check:pages and
// check:browsers, which each hand it to the page to run: it uses nothing from outside itself.
//
// `madeUp` is a name the check gave a shot (a video file's: seventy letters and no space), which
// no screen can promise to show in full. Says, in words:
//   - the page scrolls sideways, or a control or a word is off its side
//   - words cut short (an ellipsis, a line limit) or cut through by the edge of what holds them
//   - words lying over other words
//   - a headline's or a control's own word broken in two

export function crowded(madeUp) {
  const found = new Set();
  const short = (t) => t.trim().replace(/\s+/g, " ").slice(0, 34);
  // The page's own width, never `innerWidth`: on a phone the browser zooms out to fit a page that is
  // too wide, and `innerWidth` grows with it, so the two would always agree.
  const across = document.documentElement.clientWidth;
  const wide = document.documentElement.scrollWidth - across;
  if (wide > 1) found.add(`the page scrolls sideways by ${wide} px`);

  // With a sheet open, only the sheet is there to be read.
  const sheet = [...document.querySelectorAll("dialog[open]")].pop();
  const showing = (e) => (!sheet || sheet.contains(e)) && !e.closest(".sr-only, script, style, noscript, option") && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const styles = new Map();
  const style = (e) => styles.get(e) ?? styles.set(e, getComputedStyle(e)).get(e);
  // A wide table or a lane of pictures scrolls sideways on purpose. A sheet, or a list that scrolls down, doesn't.
  const lane = (e) => /auto|scroll/.test(style(e).overflowX) && e.tagName !== "DIALOG" && e.scrollHeight <= e.clientHeight + 1;
  const inLane = (e) => {
    for (let p = e; p; p = p.parentElement) if (lane(p)) return true;
    return false;
  };

  for (const e of document.querySelectorAll("a, button, input, select, textarea, summary, label")) {
    const r = e.getBoundingClientRect();
    if (r.width && r.height && (r.right > across + 1 || r.left < -1) && showing(e) && !inLane(e)) found.add(`off the side: ${short(e.innerText || e.getAttribute("aria-label") || e.tagName)}`);
  }

  const lines = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = walk.nextNode()); ) {
    const e = t.parentElement;
    if (!t.data.trim() || !showing(e)) continue;
    const said = short(t.data);
    const named = !!madeUp && (madeUp.includes(t.data.trim()) || t.data.includes(madeUp));
    const range = document.createRange();
    // An identifier (words joined by _ or a dot) may break anywhere: it is a code, not a word.
    if (!named && e.closest("h1, h2, h3, summary, button, a, label, legend"))
      for (const w of t.data.matchAll(/(?<![\p{L}\d_.])[\p{L}'’]{4,}(?![\p{L}\d_]|\.\p{L})/gu)) {
        range.setStart(t, w.index);
        range.setEnd(t, w.index + w[0].length);
        const tops = [...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top));
        if (new Set(tops).size > 1) found.add(`a word broken in two: "${w[0]}" in "${said}"`);
      }
    range.selectNodeContents(t);
    for (const r of range.getClientRects()) {
      if (r.width < 2 || r.height < 2) continue;
      // What is left to see of this line inside everything that hides what runs out of it, and the layer
      // it is drawn in (a bar that stays put while the page moves under it is a layer of its own).
      const left = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      let layer = null, free = false;
      for (let p = e; p && p !== document.body; p = p.parentElement) {
        const s = style(p);
        if (!layer && /fixed|sticky/.test(s.position)) layer = p;
        if (s.overflowX === "visible" && s.overflowY === "visible") continue;
        const box = p.getBoundingClientRect();
        const past = r.right > box.right + 2 || r.left < box.left - 2;
        const below = r.bottom > box.bottom + r.height / 4 || r.top < box.top - r.height / 4;
        if (lane(p)) free = true;
        else if (s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none") {
          if ((past || below) && !named) found.add(`cut short: "${short(p.textContent)}"`);
        } else if ((past || (below && !/auto|scroll/.test(s.overflowY))) && !free) found.add(`cut through: "${said}"`);
        left.left = Math.max(left.left, box.left);
        left.right = Math.min(left.right, box.right);
        left.top = Math.max(left.top, box.top);
        left.bottom = Math.min(left.bottom, box.bottom);
        if (s.position === "fixed") break;
      }
      // Only what can be seen of it: a long name ends in an ellipsis, and the rest of it is nowhere.
      if (!free && left.right > left.left && (left.right > across + 1 || left.left < -1)) found.add(`off the side: "${said}"`);
      if (left.right - left.left > 6 && left.bottom - left.top > 6) lines.push({ t, layer, said, ...left });
    }
  }

  lines.sort((a, b) => a.top - b.top);
  let over = 0;
  for (let i = 0; i < lines.length && over < 4; i++)
    for (let j = i + 1; j < lines.length && lines[j].top < lines[i].bottom; j++) {
      const a = lines[i], b = lines[j];
      if (a.t === b.t || a.layer !== b.layer) continue;
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 4 && y > Math.min(a.bottom - a.top, b.bottom - b.top) * 0.45) over += found.has(`words over words: "${a.said}" and "${b.said}"`) ? 0 : (found.add(`words over words: "${a.said}" and "${b.said}"`), 1);
    }
  return [...found];
}
