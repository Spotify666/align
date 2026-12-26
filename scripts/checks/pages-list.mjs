// The pages `npm run check:pages` opens. Every page under src/app is here, in KEPT_PAGES, or in
// NOT_CHECKED with the reason; tests/standards.test.ts holds the lists to the app.

export const PAGES = [
  "/", "/home", "/check", "/check/pair", "/sample", "/sample/valid_ffd", "/sample/drive", "/sample/valid_ffd/print", "/sessions", "/progress",
  "/profile", "/coach", "/library", "/models", "/models/motion", "/guide", "/science", "/privacy", "/signin", "/design", "/design-system", "/visitors", "/angles",
];

/** Samples that draw something the two in PAGES don't: the back-foot defence, the bowler's end, a photo, a recording that failed. */
export const MORE_SAMPLES = ["/sample/valid_bfd", "/sample/front_on_ffd", "/sample/photo", "/sample/capture_failed"];

/**
 * Pages that show what a person has kept, opened again with ten shots and a model on the device
 * (an empty page hides everything that only appears when there is something in it). :shot and
 * :model stand for the ids of one of each.
 */
export const KEPT_PAGES = ["/home", "/sessions", "/progress", "/report/:shot", "/report/:shot/print", "/models", "/models/edit?m=:model"];

/** Pages the check can't open on its own, and why. Each is covered another way. */
export const NOT_CHECKED = {
  "/analyse": "the same screen as /check (an older address)",
  "/report/[id]": "opened with a saved shot (KEPT_PAGES)",
  "/report/[id]/print": "opened with a saved shot (KEPT_PAGES)",
  "/sample/[key]": "checked through six of its samples",
  "/sample/[key]/print": "checked through one of its samples",
  "/library/manage": "admins only; checked by hand with the network faked (docs/13, Batch 5)",
  "/models/edit": "opened with a model on the device (KEPT_PAGES)",
  "/design/print": "the PDF's print layout: A4 landscape slides, not a phone screen",
};

// Pages that draw from the database get one sample answer, the same on every machine, so their
// tables are really checked and the live database is never called.
const TOTALS = { visits: 12, visitors: 7, median_ms: 95000 };
const LIST = (k) => [{ k, n: 5 }, { k: "Other", n: 2 }];
export const VISITS = {
  day: TOTALS, week: TOTALS, month: TOTALS, analyses: 9,
  lists: { countries: LIST("India"), devices: LIST("Phone"), systems: LIST("Android"), browsers: LIST("Chrome"), sources: LIST("Direct"), pages: LIST("/check"), results: LIST("valid"), failures: LIST("too short"), taps: LIST("Check your shot") },
};
