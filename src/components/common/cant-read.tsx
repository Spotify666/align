/** A list this device holds and the browser wouldn't open: not the same as an empty one, so it never says "none yet". */
export function CantRead({ what }: { what: string }) {
  return (
    <div className="mt-5 max-w-xl" role="alert">
      <p className="text-lg">This browser didn&apos;t let Aline open {what}. Nothing has been deleted.</p>
      <button type="button" className="btn btn-primary btn-lg mt-6" onClick={() => location.reload()}>Try again</button>
    </div>
  );
}
