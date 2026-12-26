// The picture beside a link to Aline when it is shared (WhatsApp, Messages, a search result):
// 1200 by 630, drawn with the app's own headline, mark and traced batter, so it is what the page
// shows. Run it against a built app and look at the result:
//   npx next start -p 3111 & BASE=http://localhost:3111 node scripts/share-card.mjs
// Writes src/app/opengraph-image.png (Next serves it and names it on every page).
const { chromium } = await import("playwright").catch(() => import(process.env.PLAYWRIGHT_PATH ?? "/opt/node22/lib/node_modules/playwright/index.mjs"));

const base = process.env.BASE ?? "http://localhost:3111";
const out = new URL("../src/app/opengraph-image.png", import.meta.url).pathname;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
await page.goto(base, { waitUntil: "networkidle" });
await page.evaluate(() => {
  const mark = document.querySelector("header svg").cloneNode(true);
  const batter = document.querySelector(".batter-figure svg").cloneNode(true);
  mark.setAttribute("height", "64");
  mark.setAttribute("width", "82");
  batter.removeAttribute("class");
  batter.setAttribute("style", "position:absolute;right:-30px;bottom:44px;width:760px;height:auto;opacity:1;overflow:visible");
  // The ground runs from beside the words to the edge of the picture, not under the words.
  const ground = batter.querySelector('path[stroke="var(--line-strong)"]');
  if (!ground) throw new Error("the still's ground line has changed: look at batter-figure.tsx");
  ground.setAttribute("d", ground.getAttribute("d").replace(/^M[\d.]+ ([\d.]+)H[\d.]+$/, "M170 $1H1200"));
  document.body.innerHTML = `<main style="position:relative;width:1200px;height:630px;overflow:hidden;background:var(--bg);color:var(--fg)">
    <div style="position:absolute;left:72px;top:64px;display:flex;align-items:center;gap:20px" id="name"><span class="display" style="font-size:44px">Aline</span></div>
    <h1 class="display" style="position:absolute;left:72px;top:212px;width:560px;font-size:104px;line-height:1.02;text-wrap:initial">Every shot, <span style="color:var(--brand)">explained.</span></h1>
    <p style="position:absolute;left:72px;top:470px;width:430px;font-size:32px;line-height:1.35;color:var(--fg-muted)">Film one cricket defence. See the one thing to fix.</p>
  </main>`;
  document.getElementById("name").prepend(mark);
  document.querySelector("main").append(batter);
});
await page.waitForTimeout(300);
await page.screenshot({ path: out, clip: { x: 0, y: 0, width: 1200, height: 630 } });
await browser.close();
console.log(`written ${out}`);
