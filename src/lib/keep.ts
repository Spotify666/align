// Small things kept in this browser (localStorage). Where a browser refuses (its storage switched
// off, or full), they are held for this visit instead of being lost at the next screen.

const held = new Map<string, string | null>();

export function recall(key: string): string | null {
  if (held.has(key)) return held.get(key)!;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Null forgets it. */
export function keep(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    held.delete(key);
  } catch {
    held.set(key, value);
  }
}
