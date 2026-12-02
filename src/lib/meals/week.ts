import { toIsoDate } from "./format";

/**
 * Weekly planning (Phase 3): a week runs Sunday to Saturday, as in Israel.
 * Dates are ISO days ("2026-12-04"), handled as local calendar days so a
 * change of clocks never moves a meal to another day.
 */

const local = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (iso: string, days: number) => {
  const d = local(iso);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
};

/** The Sunday on or before a day. */
export const weekStart = (iso: string) => addDays(iso, -local(iso).getDay());

export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

type Dated = { date: string | null };

/** Meals grouped by day, for the days given (others are left out). */
export function mealsByDay<T extends Dated>(meals: T[], days: string[]): Map<string, T[]> {
  const out = new Map(days.map((d) => [d, [] as T[]]));
  for (const m of meals) if (m.date && out.has(m.date)) out.get(m.date)!.push(m);
  return out;
}

/** "28.11 – 4.12", for the heading of a week. */
export function weekRange(start: string): string {
  const a = local(start);
  const b = local(addDays(start, 6));
  return `${a.getDate()}.${a.getMonth() + 1} – ${b.getDate()}.${b.getMonth() + 1}`;
}
