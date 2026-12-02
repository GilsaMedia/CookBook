"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { he } from "@/i18n/he";
import { getCurrentBook, type CurrentBook } from "@/lib/data/book";
import { createPlannedMeal, listMeals, type MealSummary } from "@/lib/data/meals";
import { isDemo } from "@/lib/demo";
import { mealLabel, toIsoDate, weekday } from "@/lib/meals/format";
import { addDays, mealsByDay, weekDays, weekRange, weekStart } from "@/lib/meals/week";

const t = he.plan;
const pill =
  "press flex h-11 items-center rounded-full px-4 text-sm font-semibold ring-1 ring-rule";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; book: CurrentBook; meals: MealSummary[] };

/** "תכנון שבועי": Sunday to Saturday, each day with its meals and a way to plan one. */
export function PlanScreen() {
  const router = useRouter();
  const today = toIsoDate(new Date());
  const [start, setStart] = useState(() => weekStart(today));
  const [state, setState] = useState<State>({ status: "loading" });
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (isDemo) return;
    let live = true;
    (async (): Promise<State> => {
      const book = await getCurrentBook();
      if (!book) return { status: "error" };
      return { status: "ready", book, meals: await listMeals(book.id) };
    })().then(
      (next) => live && setState(next),
      () => live && setState({ status: "error" }),
    );
    return () => {
      live = false;
    };
  }, []);

  const days = useMemo(() => weekDays(start), [start]);
  // Saved meals (the tray has no day yet) land on their date.
  const byDay = useMemo(
    () => mealsByDay(state.status === "ready" ? state.meals : [], days),
    [state, days],
  );

  if (isDemo) return <p className="py-16 text-center text-muted">{he.importer.demo}</p>;
  if (state.status === "loading")
    return <p className="py-16 text-center text-muted">{he.common.loading}</p>;
  if (state.status === "error")
    return <p className="py-16 text-center text-muted">{he.common.loadFailed}</p>;

  const { book } = state;
  const canPlan = book.role === "owner" || book.role === "contributor";

  async function plan(date: string) {
    setBusy(date);
    setFailed(false);
    try {
      const id = await createPlannedMeal(book.id, date);
      router.push(`/meals?id=${id}`);
    } catch {
      setFailed(true);
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <Link href="/meals" className="press flex h-11 w-fit items-center text-sm text-muted">
          {t.back}
        </Link>
        <h1 className="text-3xl font-bold">{t.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStart(addDays(start, -7))}
            className={`${pill} bg-white`}
          >
            {t.prev}
          </button>
          <span className="min-w-28 text-center text-base font-semibold" aria-live="polite">
            {weekRange(start)}
          </span>
          <button
            type="button"
            onClick={() => setStart(addDays(start, 7))}
            className={`${pill} bg-white`}
          >
            {t.next}
          </button>
          {start !== weekStart(today) && (
            <button
              type="button"
              onClick={() => setStart(weekStart(today))}
              className={`${pill} bg-white text-accent`}
            >
              {t.thisWeek}
            </button>
          )}
        </div>
      </header>

      <ol aria-label={t.days} className="flex flex-col gap-3">
        {days.map((iso) => {
          const list = byDay.get(iso) ?? [];
          return (
            <li
              key={iso}
              aria-current={iso === today ? "date" : undefined}
              className={`flex flex-col gap-2 rounded-2xl bg-white p-4 ring-1 ${
                iso === today ? "ring-accent" : "ring-rule"
              }`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-lg font-bold">
                  {t.day(weekday(iso), Number(iso.slice(8)), Number(iso.slice(5, 7)))}
                </h2>
                {canPlan && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => plan(iso)}
                    aria-label={t.planFor(weekday(iso))}
                    className="press flex h-11 items-center px-2 text-sm font-semibold text-accent disabled:opacity-50"
                  >
                    {t.plan}
                  </button>
                )}
              </div>
              {list.length === 0 ? (
                <p className="text-sm text-muted">{t.empty}</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {list.map((m) => (
                    <li key={m.id}>
                      <Link
                        href={`/meals?id=${m.id}`}
                        className="press flex min-h-11 flex-wrap items-baseline justify-between gap-x-3 py-1"
                      >
                        <span className="text-base font-semibold">
                          {mealLabel(m.title, m.date) || he.meals.trayTitle}
                        </span>
                        <span className="text-sm text-muted">{he.meals.dishes(m.dishes)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      {failed && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {he.meals.failed}
        </p>
      )}
    </div>
  );
}
