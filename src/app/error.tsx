"use client";

import Link from "next/link";
import { useEffect } from "react";

// A page that failed while drawing. Nothing saved on the device is lost: say so, offer a retry.
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[align:page-error]", error.digest ?? "", error.message);
  }, [error]);
  return (
    <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6 sm:py-20">
      <h1 className="display text-[2.2rem] sm:text-5xl">This page didn&apos;t load</h1>
      <p className="mt-4 text-lg text-fg-muted">Your saved shots are safe on this device.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary btn-lg" onClick={reset}>Try again</button>
        <Link href="/home" className="btn btn-ghost btn-lg">Go home</Link>
      </div>
    </div>
  );
}
