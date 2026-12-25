// What a browser does with the things a site keeps, where it changes what a person should do.

/**
 * Safari clears everything a site keeps after 7 days without a visit, unless the site was added to
 * the Home Screen or the Dock (WebKit's 7-day cap, 2020). "phone" is an iPhone or iPad. Null
 * everywhere else.
 */
export function safariClears(nav: { userAgent: string; maxTouchPoints?: number; standalone?: boolean } = navigator, installed = matchMedia("(display-mode: standalone)").matches): "phone" | "computer" | null {
  const ua = nav.userAgent;
  if (!/Version\/[\d.]+.*Safari\//.test(ua) || /Chrome|Chromium|Android|CriOS|FxiOS|EdgiOS/.test(ua) || installed || nav.standalone) return null;
  // An iPad says it is a Mac; a Mac has no touch screen.
  return /iPhone|iPad|iPod/.test(ua) || (nav.maxTouchPoints ?? 0) > 1 ? "phone" : "computer";
}
