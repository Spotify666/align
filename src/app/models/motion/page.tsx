import type { Metadata } from "next";
import { MotionInspector } from "@/components/model/motion-inspector";

export const metadata: Metadata = {
  title: "Shots in motion",
  description: "Watch a cricket shot slowed down, moment by moment, from the side or the front.",
};

export default function Page() {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
      <h1 className="display text-[2.2rem] sm:text-5xl">Shots in motion</h1>
      <p className="mt-3 text-lg text-fg-muted">Slow a shot down and look at it from every side.</p>
      <div className="mt-7">
        <MotionInspector />
      </div>
    </div>
  );
}
