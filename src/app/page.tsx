import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Chevron } from "@/components/icons";
import { BatterFigure } from "@/components/landing/batter-figure";
import { AnswerLines, Angle } from "@/components/report/answer";
import { analyze } from "@/engine/analyze";
import { fixture } from "@/engine/fixtures";
import { plainSummary } from "@/engine/summary";
import { forDisplay } from "@/lib/display-text";

export const metadata: Metadata = { title: { absolute: "Aline · Every shot, explained" } };

const AT = { analysisId: "landing-sample", createdAt: "2026-01-01T00:00:00.000Z" };

const STEPS = [
  { name: "Film", text: "One defence, from the side, head to feet." },
  { name: "Check", text: "Aline reads it on your phone. No sign-up." },
  { name: "Practise", text: "One drill. Then film again and see the change." },
];

// What is true today, said in the open: what is graded, where the video goes, how far it is tested.
const TRUE_TODAY: Array<{ id?: string; text: string; link?: [href: string, label: string] }> = [
  { text: "Two shots are graded: the front-foot and the back-foot defence." },
  { text: "Your video never leaves your phone." },
  { id: "levels", text: "You choose how much detail you see, from a beginner to a professional." },
  { text: "Aline is new. Its ranges come from coaching and are still being tested on players.", link: ["/science", "How it's measured"] },
  { id: "coaches", text: "Coaches can review the shots their players share, and set drills.", link: ["/coach", "For coaches"] },
];

// The landing page: what Aline does, shown on a real batter, and one button. Under it, what comes
// back (made by the engine from a generated example, on the server), how it works in three lines,
// and what is true today. It has its own header and footer (the app shell steps aside on "/").
export default function Landing() {
  const sample = plainSummary(forDisplay(analyze(fixture("valid_ffd"), AT)));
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
          <p className="mt-2 max-w-md text-lg leading-snug text-fg-muted sm:mt-5 sm:text-xl low:mt-2 low:text-lg">Film one defence. See what was good, and the one thing to fix.</p>
        </div>
        <div className="order-3 mt-3 flex flex-col gap-1 big:order-1 sm:max-w-sm wide:order-none wide:col-start-1 wide:row-start-3 wide:mt-8 low:row-start-2 low:mt-4">
          <Link href="/check" className="btn btn-primary btn-lg w-full">Check your shot</Link>
          <Link href="/sample/valid_ffd" prefetch={false} className="btn btn-quiet w-full">See a sample result</Link>
        </div>
        <div className="order-2 sm:mt-6 wide:order-none wide:col-start-2 wide:row-span-3 wide:row-start-1 low:row-span-2 wide:mt-0 wide:self-center">
          <BatterFigure />
        </div>
      </section>

      <section aria-labelledby="sample-h" className="border-t border-line">
        <div className="mx-auto grid w-full max-w-6xl gap-x-12 gap-y-6 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:py-20">
          <h2 id="sample-h" className="display text-3xl sm:text-4xl">What you get back</h2>
          <div>
            <div className="flex items-center justify-between gap-3 big:flex-wrap">
              <span className="text-sm text-fg-subtle">Sample</span>
              <Angle label={sample.angle.short} />
            </div>
            <p className="display mt-3 text-2xl sm:text-3xl">{sample.verdict}</p>
            <AnswerLines className="mt-5" lines={sample.lines} />
          </div>
        </div>
      </section>

      <section id="how" aria-labelledby="how-h" className="scroll-mt-6 border-t border-line">
        <div className="mx-auto grid w-full max-w-6xl gap-x-12 gap-y-6 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:py-20">
          <h2 id="how-h" className="display text-3xl sm:text-4xl">How it works</h2>
          <ol className="space-y-5 text-lg leading-snug">
            {STEPS.map((s) => (
              <li key={s.name} className="grid grid-cols-[5.75rem_1fr] gap-x-3 big:grid-cols-1">
                <span className="font-semibold">{s.name}</span>
                <span className="text-fg-muted">{s.text}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="true-h" className="border-t border-line">
        <div className="mx-auto grid w-full max-w-6xl gap-x-12 gap-y-6 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:py-20">
          <h2 id="true-h" className="display text-3xl sm:text-4xl">True today</h2>
          <div>
            <ul className="divide-y divide-line border-y border-line">
              {TRUE_TODAY.map((t) => (
                <li key={t.text} id={t.id} className="scroll-mt-20 py-4">
                  {t.text}
                  {t.link && (
                    <Link href={t.link[0]} prefetch={false} className="-mb-2 flex min-h-11 w-fit items-center gap-1 font-medium underline-offset-4 hover:underline">
                      {t.link[1]}
                      <Chevron size={16} className="text-fg-subtle" />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
            <Link href="/check" className="btn btn-primary btn-lg mt-10 w-full sm:w-auto sm:min-w-72">Check your shot</Link>
          </div>
        </div>
      </section>

      <footer className="mt-auto border-t border-line">
        <nav aria-label="Footer" className="mx-auto flex max-w-6xl flex-wrap gap-x-6 px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-sm text-fg-muted sm:px-6">
          {[["/guide", "How to film"], ["/sample", "Sample results"], ["/science", "How it's measured"], ["/privacy", "Privacy"], ["/visitors", "Visitors"]].map(([href, label]) => (
            <Link key={href} href={href!} prefetch={false} className="inline-flex min-h-11 items-center hover:text-fg">{label}</Link>
          ))}
        </nav>
      </footer>
    </main>
  );
}
