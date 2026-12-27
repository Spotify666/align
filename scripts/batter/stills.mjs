// The batter as a picture at the three moments of his shot, see-through round him, for each theme: contact for before he is
// drawn himself (components/common/batter-shot.tsx), all three on the landing page (components/common/in-pictures.tsx):
// public/art/batter/<backlift|foot-down|contact>-<dark|light>.webp. Run it against a
// built app after the batter or the filmed shot changes, and look at the result:
//   npx next start -p 3111 & BASE=http://localhost:3111 node scripts/batter/stills.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const MOMENTS = { backlift: "Backlift", "foot-down": "Foot down", contact: "Contact" };
for (const theme of ["dark", "light"]) for (const [moment, label] of Object.entries(MOMENTS)) {
  const page = await browser.newPage({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await page.addInitScript((t) => localStorage.setItem("align.theme", t), theme);
  await page.goto(`${process.env.BASE ?? "http://localhost:3111"}/home`, { waitUntil: "load" });
  const box = page.locator(".batter-figure > div");
  await box.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector(".batter-figure canvas") && !document.querySelector(".batter-figure .batter-still"), null, { timeout: 60000 });
  if ((await page.evaluate(() => document.documentElement.dataset.theme ?? "dark")) !== theme) throw new Error(`the page isn't ${theme}`);
  await page.locator(".batter-figure").getByRole("button", { name: label }).click();
  // Only him: his own box on an empty, see-through page.
  await box.evaluate((el) => {
    el.querySelector("svg").remove();
    const { width, height } = el.getBoundingClientRect();
    Object.assign(el.style, { position: "fixed", left: "0", top: "0", width: `${width}px`, height: `${height}px`, zIndex: "99" });
    document.body.append(el);
    for (const other of [...document.body.children]) if (other !== el) other.style.visibility = "hidden";
    for (const e of [document.documentElement, document.body]) e.style.setProperty("background", "transparent", "important");
  });
  await page.waitForTimeout(500);
  const png = await box.count().then(() => page.locator("body > div:has(> div > canvas)").screenshot({ omitBackground: true }));
  const webp = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
    c.getContext("2d").drawImage(img, 0, 0);
    return c.toDataURL("image/webp", 0.86).split(",")[1];
  }, `data:image/png;base64,${png.toString("base64")}`);
  const file = new URL(`../../public/art/batter/${moment}-${theme}.webp`, import.meta.url).pathname;
  writeFileSync(file, Buffer.from(webp, "base64"));
  console.log(file, Math.round(Buffer.from(webp, "base64").length / 1024), "KB");
  await page.close();
}
await browser.close();
