import { describe, expect, it } from "vitest";
import { everyRow, PAGE_OF_ROWS, rowsById } from "@/lib/supabase/rows";

// The database answers with at most 1,000 rows and doesn't say there are more. A list read once
// was quietly cut short: "Download my data" past about 33 saved shots (30 measures each), a coach's
// spreadsheet past 1,000 rows.
const table = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
const db = (rows: Array<{ id: number }>, asked: Array<[number, number]> = []) => (from: number, to: number) => {
  asked.push([from, to]);
  return Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + PAGE_OF_ROWS)), error: null });
};

describe("reading a whole list", () => {
  it.each([0, 1, 999, 1000, 1001, 3456])("%i rows come back, each once and in order", async (n) => {
    expect(await everyRow<{ id: number }>(db(table(n)))).toEqual(table(n));
  });
  it("asks for one page when one is enough", async () => {
    const asked: Array<[number, number]> = [];
    await everyRow(db(table(12), asked));
    expect(asked).toEqual([[0, 999]]);
  });
  it("fails whole when a later page fails: a part is never passed off as all of it", async () => {
    const page = (from: number) => Promise.resolve(from ? { data: null, error: { message: "timeout" } } : { data: table(1000), error: null });
    await expect(everyRow(page)).rejects.toThrow("timeout");
  });
  it("asks by id a hundred at a time, and for nothing when there is nothing to ask", async () => {
    const asked: number[] = [];
    const some = (ids: string[]) => (asked.push(ids.length), Promise.resolve({ data: ids.map((id) => ({ id })), error: null }));
    const ids = Array.from({ length: 230 }, (_, i) => String(i));
    expect(await rowsById<{ id: string }>(ids, some)).toHaveLength(230);
    expect(asked).toEqual([100, 100, 30]);
    asked.length = 0;
    expect(await rowsById([], some)).toEqual([]);
    expect(asked).toEqual([]);
  });
});
