import type { Metadata } from "next";
import Link from "next/link";
import { preload } from "react-dom";
import { Logo } from "@/components/brand/logo";
import { Info, Lock, Target } from "@/components/icons";
import { BatterShot } from "@/components/common/batter-shot";
import { InPictures } from "@/components/common/in-pictures";

export const metadata: Metadata = { title: { absolute: "Aline · Every shot, explained" } };

// What is true today, said in the open: what is graded, where the video goes, how far it is tested.
const TRUE_TODAY = [
  { Icon: Lock, text: "Your video stays on your phone" },
  { Icon: Target, text: "Front-foot and back-foot defence, for now" },
  { Icon: Info, text: "New, and still being tested on players" },
];

// The landing page: what Aline does, shown on a real batter, and one button. Under it, how it works in three pictures
// and what is true today in three lines. It has its own header and footer (the app shell steps aside on "/").
export default function Landing() {
  // He is the first thing looked at: fetched with the page, not after its styles.
  preload("/art/batter/stance-dark.webp", { as: "image", fetchPriority: "high" });
  return (
    <main id="main" className="landing flex min-h-svh flex-col bg-bg text-fg">
      <header className="mx-auto flex min-h-14 w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 pt-[env(safe-area-inset-top)] sm:min-h-16 sm:px-6">
        <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2.5" aria-label="Aline">
          <Logo size={26} name={false} />
          <span className="text-base font-semibold tracking-tight">Aline</span>
        </Link>
        <Link href="/home" prefetch={false} className="inline-flex min-h-11 items-center whitespace-nowrap px-2 font-medium text-fg-muted hover:text-fg big:px-0">Open the app</Link>
      </header>

      {/* On a phone: the words, the batter, then the button under the thumb (large letters: the button
          before the batter, or it is two screens down). On a wide screen: the words and the button
          beside the batter. */}
      <section className="mx-auto grid w-full max-w-6xl gap-x-12 px-4 pb-16 pt-1 sm:px-6 sm:pt-3 wide:grid-cols-[1fr_1.15fr] wide:grid-rows-[1fr_auto_1fr] wide:pb-24 wide:pt-10 low:grid-rows-[auto_1fr] low:pb-10 low:pt-0">
        <div className="wide:col-start-1 wide:row-start-2 low:row-start-auto">
          <h1 className="display text-[min(2.6rem,16.5vw)] leading-[1.02] sm:text-6xl wide:text-7xl low:text-5xl">
            Every shot, <span className="text-brand">explained.</span>
          </h1>
          <p className="mt-2 max-w-md text-lg leading-snug text-fg-muted sm:mt-5 sm:text-xl low:mt-2 low:text-lg">Film your defence. See what to fix.</p>
        </div>
        <div className="order-3 mt-3 flex flex-col gap-1 big:order-1 sm:max-w-sm wide:order-none wide:col-start-1 wide:row-start-3 wide:mt-8 low:row-start-2 low:mt-4">
          <Link href="/check" className="btn btn-primary btn-lg w-full">Check your shot</Link>
          <Link href="/sample/valid_ffd" prefetch={false} className="btn btn-quiet w-full">See a sample result</Link>
        </div>
        <div className="order-2 sm:mt-6 wide:order-none wide:col-start-2 wide:row-span-3 wide:row-start-1 low:row-span-2 wide:mt-0 wide:self-center">
          <BatterShot />
        </div>
      </section>

      <section id="how" aria-labelledby="how-h" className="scroll-mt-6 border-t border-line">
        <h2 id="how-h" className="sr-only">How it works</h2>
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:py-20">
          <InPictures />
          <ul aria-label="True today" className="mx-auto mt-12 flex w-fit flex-col gap-x-10 gap-y-3 text-fg-muted lg:mt-16 lg:flex-row">
            {TRUE_TODAY.map(({ Icon, text }) => (
              <li key={text} className="flex items-center gap-3">
                <Icon size={20} className="shrink-0 text-fg" />
                {text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="mt-auto border-t border-line">
        <nav aria-label="Footer" className="mx-auto flex max-w-6xl flex-wrap gap-x-6 px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-sm text-fg-muted sm:px-6">
          {[["/guide", "How to film"], ["/sample", "Sample results"], ["/science", "How it's measured"], ["/coach", "For coaches"], ["/privacy", "Privacy"], ["/visitors", "Visitors"]].map(([href, label]) => (
            <Link key={href} href={href!} prefetch={false} className="inline-flex min-h-11 items-center hover:text-fg">{label}</Link>
          ))}
        </nav>
      </footer>
    </main>
  );
}
