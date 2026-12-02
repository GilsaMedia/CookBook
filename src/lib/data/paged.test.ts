import { describe, expect, it } from "vitest";
import { allRows } from "./paged";

describe("allRows", () => {
  const table = Array.from({ length: 2345 }, (_, i) => i);
  const page = (from: number, to: number) =>
    Promise.resolve({ data: table.slice(from, to + 1), error: null });

  it("reads every page, not just the first 1,000 rows", async () => {
    expect(await allRows(page)).toEqual(table);
  });

  it("stops after a short page, and on an exact multiple after one empty page", async () => {
    const calls: number[] = [];
    const exact = Array.from({ length: 2000 }, (_, i) => i);
    const rows = await allRows((from, to) => {
      calls.push(from);
      return Promise.resolve({ data: exact.slice(from, to + 1), error: null });
    });
    expect(rows).toHaveLength(2000);
    expect(calls).toEqual([0, 1000, 2000]);
  });

  it("throws the query's error", async () => {
    await expect(
      allRows(() => Promise.resolve({ data: null, error: new Error("denied") })),
    ).rejects.toThrow("denied");
  });
});
