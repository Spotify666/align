/** The most rows the database gives at once. Past it, it says nothing of the rest. */
export const PAGE_OF_ROWS = 1000;

/**
 * Every row of a query, a page at a time. The query must have a full order (a unique column last),
 * or a row could be missed between two pages. Fails if any page fails: a part of a list is never
 * passed off as all of it.
 */
export async function everyRow<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_OF_ROWS) {
    const { data, error } = await page(from, from + PAGE_OF_ROWS - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    all.push(...rows);
    if (rows.length < PAGE_OF_ROWS) return all;
  }
}

/** Every row whose id is one of `ids`, asked for a hundred ids at a time (they travel in the address). */
export async function rowsById<T>(ids: string[], some: (ids: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const all: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await some(ids.slice(i, i + 100));
    if (error) throw new Error(error.message);
    all.push(...((data ?? []) as T[]));
  }
  return all;
}
