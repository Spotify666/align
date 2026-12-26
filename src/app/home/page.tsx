import type { Metadata } from "next";
import Link from "next/link";
import { HomeNext } from "@/components/home/home-next";
import { LearnTheShot } from "@/components/home/shot-video";
import { MotionFigure } from "@/components/home/motion-figure";

// The app's home: the next shot first, then the last answer, then a real defence played with the
// line Aline reads, and a coach playing each shot. Everything else is a tap away in the menu.

export const metadata: Metadata = { title: "Home" };

export default function AppHome() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6 sm:pt-12">
      <section className="lg:grid lg:grid-cols-[1fr_22rem] lg:items-end lg:gap-12">
        <div>
          <h1 className="display text-[min(2.6rem,16.5vw)] sm:text-6xl">Film one shot.</h1>
          <p className="mt-2 text-lg leading-snug text-fg-muted sm:text-xl">See what was good, and the one thing to fix.</p>
        </div>
        <Link href="/check" className="btn btn-primary btn-lg mt-6 w-full lg:mt-0">Check your shot</Link>
      </section>

      <HomeNext />

      <section aria-labelledby="line-h" className="mt-14 lg:grid lg:grid-cols-2 lg:gap-12">
        <MotionFigure>
          <h2 id="line-h" className="display text-3xl sm:text-4xl">The line Aline reads</h2>
          <p className="mt-2 text-lg leading-snug text-fg-muted">Head, front shoulder, front knee and toe, in one line until contact.</p>
        </MotionFigure>
      </section>

      <LearnTheShot className="mt-16" />
    </div>
  );
}
