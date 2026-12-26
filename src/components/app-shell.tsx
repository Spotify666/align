"use client";

import { ENGINE_VERSION } from "@/engine/registry";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { openSheet } from "@/lib/open-sheet";
import { Home, List, Menu, Plus, Trend, User, Cross } from "./icons";
import { Logo } from "./brand/logo";
import { ThemeToggle } from "./theme-toggle";

// Navigation, kept to what a player does: film, look back, get better. Everything else is one
// tap away in the menu, in words that say what is there; the pages about the app itself
// (screens and flows, visitors) sit in the small print at the bottom.
const PRIMARY = [
  { href: "/sessions", label: "Shots" },
  { href: "/progress", label: "Progress" },
  { href: "/guide", label: "How to film" },
  { href: "/coach", label: "For coaches" },
];

const TABS = [
  { href: "/home", label: "Home", Icon: Home },
  { href: "/sessions", label: "Shots", Icon: List },
  { href: "/check", label: "Check", Icon: Plus, primary: true },
  { href: "/progress", label: "Progress", Icon: Trend },
  { href: "/profile", label: "Profile", Icon: User },
];
/** The bar is sized by the screen as well as by the letters: its five names fit side by side on a page zoomed to twice its size too. */
const TAB_SIZE = "min(1.375rem, 33px, 8.5vw)";
const TAB_ICON = { width: TAB_SIZE, height: TAB_SIZE };

const MENU = [
  { href: "/guide", label: "How to film" },
  { href: "/sample", label: "Sample results" },
  { href: "/models", label: "Shot models" },
  { href: "/library", label: "Reference library" },
  { href: "/coach", label: "For coaches" },
  { href: "/science", label: "How it's measured" },
  { href: "/privacy", label: "Privacy" },
];

const SMALL_PRINT = [
  { href: "/privacy", label: "Privacy" },
  { href: "/design", label: "Screens and flows" },
  { href: "/visitors", label: "Visitors" },
];

/** The same mark and name on every page (the owner, 2026-11-17: one logo everywhere). */
const Brand = () => (
  <>
    <Logo size={26} name={false} />
    <span className="text-base font-semibold tracking-tight">Aline</span>
  </>
);

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const active = (href: string) => path === href || path.startsWith(`${href}/`);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The landing page and the printed reports stand on their own, without the app's header, tabs or footer.
  if (path === "/" || path.endsWith("/print")) return <>{children}</>;

  const show = () => {
    openSheet(menu.current);
    setOpen(true);
  };
  const hide = () => menu.current?.close();

  return (
    <div className="min-h-dvh flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 btn btn-primary">
        Skip to content
      </a>
      <header
        className={`sticky top-0 z-40 border-b bg-bg pt-[env(safe-area-inset-top)] transition-[border-color] duration-200 ${scrolled ? "border-line" : "border-transparent"}`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <Link href="/home" className="flex min-h-11 items-center gap-2.5" aria-label="Aline home">
            <Brand />
          </Link>
          <nav aria-label="Primary" className="hidden lg:flex items-center gap-1 text-[0.95rem]">
            {PRIMARY.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active(n.href) ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full px-4 transition-colors ${active(n.href) ? "bg-tint text-fg" : "text-fg-muted hover:text-fg"}`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/profile" className="hidden lg:inline-flex btn btn-quiet">
              Profile
            </Link>
            {/* On a phone the check button is the middle tab. */}
            <Link href="/check" className="hidden md:inline-flex btn btn-primary">
              Check your shot
            </Link>
            <button
              className="lg:hidden inline-flex h-[min(2.75rem,60px)] w-[min(2.75rem,60px)] items-center justify-center rounded-full border border-line-strong"
              aria-label="Open menu"
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={show}
            >
              <Menu />
            </button>
          </div>
        </div>
      </header>

      <dialog ref={menu} className="menu-sheet" aria-label="Menu" onClose={() => setOpen(false)}>
        <div className="flex min-h-full flex-col px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] sm:px-6">
          <div className="flex h-16 shrink-0 items-center justify-between">
            <Link href="/home" onClick={hide} className="flex min-h-11 items-center gap-2.5" aria-label="Aline home">
              <Brand />
            </Link>
            <button className="inline-flex h-[min(2.75rem,60px)] w-[min(2.75rem,60px)] items-center justify-center rounded-full border border-line-strong" aria-label="Close menu" onClick={hide}>
              <Cross />
            </button>
          </div>
          <nav aria-label="More" className="mt-2">
            <ul>
              {MENU.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={hide}
                    aria-current={active(href) ? "page" : undefined}
                    className={`display flex min-h-14 items-center text-[1.6rem] transition-colors ${active(href) ? "text-brand" : "text-fg hover:text-brand"}`}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-auto pt-8">
            <ThemeToggle />
          </div>
        </div>
      </dialog>

      <main id="main" className="flex-1 pb-[calc(min(5.25rem,96px)+env(safe-area-inset-bottom))] md:pb-0">
        <div className="min-h-[calc(100dvh-4rem)]">{children}</div>
        <footer className="md:hidden mt-10 flex flex-wrap gap-x-5 border-t border-line px-4 py-2 text-sm text-fg-subtle">
          {SMALL_PRINT.map((l) => (
            <Link key={l.href} href={l.href} prefetch={false} className="inline-flex min-h-11 items-center hover:text-fg">{l.label}</Link>
          ))}
        </footer>
      </main>

      <footer className="hidden md:block border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-10 gap-y-4 px-6 py-6 text-sm">
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 text-fg-muted">
            {[...MENU.filter((m) => !PRIMARY.some((p) => p.href === m.href)), ...SMALL_PRINT.slice(1)].map((l) => (
              <Link key={l.href} href={l.href} prefetch={false} className="inline-flex min-h-11 items-center hover:text-fg">{l.label}</Link>
            ))}
          </nav>
          <ThemeToggle />
          <p className="basis-full text-fg-subtle">A prototype (engine {ENGINE_VERSION}), not yet validated on real athletes. Not a medical assessment.</p>
        </div>
      </footer>

      <nav aria-label="Tabs" className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]">
        <ul className="grid grid-cols-5">
          {TABS.map(({ href, label, Icon, primary }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={active(href) ? "page" : undefined}
                className={`flex h-[min(4.5rem,84px,22.5vw)] flex-col items-center justify-center gap-[min(0.25rem,1.25vw)] text-[min(4.1vw,clamp(13px,0.8rem,3.9vw))] font-medium transition-colors ${active(href) ? "text-fg" : "text-fg-subtle"}`}
              >
                {primary ? (
                  <span className="flex h-[min(2.5rem,44px,12.5vw)] w-[min(3.5rem,62px,17.5vw)] items-center justify-center rounded-full bg-brand text-brand-fg">
                    <Icon size={22} style={TAB_ICON} />
                  </span>
                ) : (
                  <Icon size={22} style={TAB_ICON} strokeWidth={active(href) ? 2.4 : 1.8} />
                )}
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
