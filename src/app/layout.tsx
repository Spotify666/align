import { HoldSheet } from "@/components/common/hold";
import type { Metadata, Viewport } from "next";
import { Archivo, Geist } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import { iconUrl } from "@/lib/icon-version";
import { Providers } from "@/components/providers";
import { DAYLIGHT_BAR } from "@/lib/theme";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
// Display: wide and heavy, for headlines and big numbers (the second design, docs/13).
const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo", display: "swap", axes: ["wdth"] });

// What a search result, a shared link and an installed app say about it.
const ABOUT = "AI-assisted cricket analysis. Film one defence on your phone. See what was good and the one thing to fix. Your video stays on your phone.";

export const metadata: Metadata = {
  // Where a link's picture is fetched from; the same build answers at both of the site's addresses.
  metadataBase: new URL("https://alynn.vercel.app"),
  title: { default: "Aline · Cricket shot analysis", template: "%s · Aline" },
  description: ABOUT,
  applicationName: "Aline",
  appleWebApp: { capable: true, title: "Aline", statusBarStyle: "black" },
  icons: { apple: iconUrl("/apple-touch-icon.png"), icon: [{ url: iconUrl("/icon.svg"), type: "image/svg+xml" }] },
  formatDetection: { telephone: false },
  // The picture beside a shared link is src/app/opengraph-image.png (scripts/share-card.mjs).
  openGraph: { type: "website", siteName: "Aline", title: "Aline · Every shot, explained", description: ABOUT },
  twitter: { card: "summary_large_image" },
  // Which build this page is (the version watch compares it with the live one).
  other: { "aline-build": process.env.NEXT_PUBLIC_BUILD_ID ?? "" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#050505" },
    { media: "(prefers-color-scheme: dark)", color: "#050505" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Applies a saved choice of theme before first paint (no flash). Dark unless the batter chose daylight;
// the browser's own bar follows it (theme-toggle.tsx does the same when it is changed).
const themeScript = `try{var t=localStorage.getItem("align.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t;if(t==="light"){var m=document.createElement("meta");m.id="bar-colour";m.name="theme-color";m.content="${DAYLIGHT_BAR}";document.head.prepend(m)}if((localStorage.getItem("align.shown-hand")||JSON.parse(localStorage.getItem("align.profile.v1")||"{}").handedness)==="left")document.documentElement.dataset.hand="left"}catch(e){}`;

// Browsers from before 2023 can't run the page: its buttons would do nothing and nobody would be told
// why. Written for them, so it asks for nothing newer than they have.
const oldBrowserScript = `if(!(window.CompressionStream&&window.CSS&&CSS.supports&&CSS.supports("color","color-mix(in srgb, red, blue)")))document.getElementById("old-browser").removeAttribute("hidden")`;
const NOTE = { margin: 0, padding: "14px 16px", background: "#F4F1E8", color: "#050505", font: "500 16px/1.45 system-ui, sans-serif" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-ui={process.env.NEXT_PUBLIC_UI === "1" ? undefined : "2"} className={`${geist.variable} ${archivo.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <noscript>
          <p style={NOTE}>Aline needs JavaScript to check a shot. Switch it on in this browser&apos;s settings.</p>
        </noscript>
        <p id="old-browser" hidden suppressHydrationWarning style={NOTE}>This browser is too old to check a shot. Update it, or open Aline on another phone or computer.</p>
        <script dangerouslySetInnerHTML={{ __html: oldBrowserScript }} />
        <Providers>
          <AppShell>{children}</AppShell>
          <HoldSheet />
        </Providers>
      </body>
    </html>
  );
}
