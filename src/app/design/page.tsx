import type { Metadata } from "next";
import Link from "next/link";
import { OpenOnHash } from "@/components/common/open-on-hash";
import { ScreenMap } from "@/components/design/screen-map";
import { Download } from "@/components/icons";
import { DESIGN_PDF, FLOWS, SCREENS } from "@/lib/screen-map";

// The screen map: every flow through Aline, screen by screen, and the same thing as a document
// to download. The data is src/lib/screen-map.ts; the pictures and the PDF come from scripts/design/.

export const metadata: Metadata = {
  title: "Screens and flows",
  description: "Every flow through Aline as the screens you meet, in order, with what each one is for.",
};

export default function DesignPage() {
  return (
    <div className="px-4 pb-14 sm:px-6">
      <OpenOnHash />
      <header className="mx-auto max-w-6xl pb-8 pt-6 sm:pt-10">
        <h1 className="display text-[2.2rem] sm:text-5xl">Screens and flows</h1>
        <p className="mt-2 max-w-xl text-lg leading-snug text-fg-muted">
          {FLOWS.length} flows, {SCREENS.length} screens, in the order you meet them. The people in them are drawn or made up.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={DESIGN_PDF} download="aline-design.pdf" className="btn btn-primary">
            <Download size={16} /> Download as a PDF
          </a>
          <Link href="/design-system" className="btn btn-ghost">Colours and type</Link>
        </div>
      </header>
      <ScreenMap />
    </div>
  );
}
