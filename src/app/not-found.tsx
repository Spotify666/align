import Link from "next/link";

export const metadata = { title: "Page not found" };

// Any address the app doesn't have (and a sample that doesn't exist): say so and offer the way in.
export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6 sm:py-20">
      <h1 className="display text-[2.2rem] sm:text-5xl">This page isn&apos;t here</h1>
      <p className="mt-4 text-lg text-fg-muted">The link may be old or mistyped.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/home" className="btn btn-primary btn-lg">Go home</Link>
        <Link href="/check" className="btn btn-ghost btn-lg">Check your shot</Link>
      </div>
    </div>
  );
}
