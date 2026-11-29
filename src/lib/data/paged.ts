/** The most rows the API returns for one request (PostgREST max_rows). */
const PAGE = 1000;

/**
 * Every row a query returns, a page at a time. A single request stops at
 * 1,000 rows without saying so, which a large book's ingredients pass.
 * The query must have a stable order (e.g. by id) so pages don't overlap.
 */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}
