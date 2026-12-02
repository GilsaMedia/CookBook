"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { he } from "@/i18n/he";
import { getKitchen } from "@/lib/data/kitchen";
import { explainMenu } from "@/lib/ai/client";
import { DEFAULT_KITCHEN, kitchenWarnings, type Kitchen } from "@/lib/meals/kitchen";
import { KitchenWarnings } from "@/components/meals/KitchenWarnings";
import { listMarked } from "@/lib/data/marks";
import { isDemo } from "@/lib/demo";
import {
  buildMenu,
  itemsSaved,
  missingSlots,
  type Candidate,
  type MealKind,
  type Reason,
} from "@/lib/meals/builder";
import type { RecipeCard } from "@/lib/recipes/types";

const t = he.menuBuilder;
const pill =
  "press flex h-11 items-center rounded-full px-4 text-sm font-semibold ring-1 ring-rule";

const reasonText = (r: Reason): string => {
  switch (r.kind) {
    case "fills":
      return t.fills(t.slots[r.slot]);
    case "shares":
      return t.shares(r.count, r.names.join(", "));
    case "ahead":
      return t.ahead;
    case "favorite":
      return t.favorite;
    case "kept":
      return t.kept;
  }
};

/**
 * "בונה התפריט" (PRD §13.1): completes the meal from this book's recipes.
 * Each suggestion says why it fits; a dish can be locked (it stays through
 * a rebuild) or swapped (the next best takes its place).
 */
export function MenuBuilder({
  bookId,
  inMeal,
  library,
  onAddAll,
}: {
  bookId: string;
  /** Recipe ids already in the meal. */
  inMeal: string[];
  library: RecipeCard[];
  onAddAll: (recipes: RecipeCard[]) => Promise<void>;
}) {
  const [kind, setKind] = useState<MealKind>("friday");
  const [maxOven, setMaxOven] = useState(2);
  const [locked, setLocked] = useState<string[]>([]);
  const [skip, setSkip] = useState<string[]>([]);
  const [marked, setMarked] = useState<{ favorites: Set<string>; didnt: Set<string> }>();
  const [busy, setBusy] = useState(false);
  const [kitchen, setKitchen] = useState<Kitchen>(DEFAULT_KITCHEN);
  const [why, setWhy] = useState<{ status: "idle" | "busy" | "failed" | "done"; text?: string }>({
    status: "idle",
  });

  // Favorites and "לא עבד" refine the choice; without them the builder still works.
  useEffect(() => {
    if (isDemo) return;
    let live = true;
    listMarked(bookId).then(
      (m) => live && setMarked(m),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [bookId]);

  // The kitchen's ovens and burners; the default one until they load.
  useEffect(() => {
    if (isDemo) return;
    let live = true;
    getKitchen(bookId).then((k) => live && setKitchen(k));
    return () => {
      live = false;
    };
  }, [bookId]);

  const base = useMemo(
    () => inMeal.map((id) => library.find((r) => r.id === id)).filter((r): r is Candidate => !!r),
    [inMeal, library],
  );

  const input = {
    recipes: library,
    base,
    kind,
    maxOven,
    favorites: marked?.favorites,
    didnt: marked?.didnt,
  };
  const menu = useMemo(
    () => buildMenu({ ...input, locked, skip }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `input` is rebuilt every render
    [library, base, kind, maxOven, kitchen, locked, skip, marked],
  );
  const missing = missingSlots(base, kind);
  const unfilled = missing.length - menu.length;
  const warnings = kitchenWarnings([...base, ...menu.map((p) => p.recipe)], kitchen);
  const saved = itemsSaved([...base, ...menu.map((p) => p.recipe)]);

  const reset = () => {
    setLocked([]);
    setSkip([]);
    setWhy({ status: "idle" });
  };

  // Claude's short explanation of why this menu works: only the dishes and
  // the reasons the rules gave, so it has nothing to make up.
  async function askWhy() {
    setWhy({ status: "busy" });
    try {
      const text = await explainMenu(
        bookId,
        menu.map((p) => ({
          title: p.recipe.title,
          slot: t.slots[p.slot],
          reasons: p.reasons.map(reasonText),
        })),
        base.map((r) => r.title),
      );
      setWhy({ status: "done", text });
    } catch {
      setWhy({ status: "failed" });
    }
  }

  function swap(id: string) {
    // Everything else stays; this dish is out, and the next best takes its slot.
    setLocked(menu.filter((p) => p.recipe.id !== id).map((p) => p.recipe.id));
    setSkip((s) => [...s, id]);
  }

  const toggleLock = (id: string) =>
    setLocked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  async function addAll() {
    setBusy(true);
    try {
      await onAddAll(menu.map((p) => p.recipe));
      reset();
    } finally {
      setBusy(false);
    }
  }

  const chip = (active: boolean) => `${pill} ${active ? "bg-ink text-paper" : "bg-white text-ink"}`;

  return (
    <section
      aria-labelledby="menu-builder"
      className="flex flex-col gap-4 rounded-2xl bg-white p-4 ring-1 ring-rule"
    >
      <header className="flex flex-col gap-1">
        <h2 id="menu-builder" className="text-xl font-bold">
          {t.title}
        </h2>
        <p className="text-sm text-muted">{t.hint}</p>
      </header>

      <div role="group" aria-label={t.kindLabel} className="flex flex-wrap gap-2">
        {(Object.keys(t.kinds) as MealKind[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              reset();
            }}
            className={chip(kind === k)}
          >
            {t.kinds[k]}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <span className="text-sm font-medium">{t.ovenLabel}</span>
        {[0, 1, 2, 3].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={maxOven === n}
            onClick={() => {
              setMaxOven(n);
              reset();
            }}
            className={`${chip(maxOven === n)} min-w-11 justify-center px-0`}
          >
            {n}
          </button>
        ))}
      </div>

      {menu.length === 0 ? (
        <p role="status" className="text-sm text-muted">
          {t.empty}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule">
          {menu.map((p) => (
            <li key={p.recipe.id} data-testid="pick" className="flex flex-col gap-1 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <Link
                  href={`/recipe?id=${p.recipe.id}`}
                  className="text-base font-semibold underline-offset-4 hover:underline"
                >
                  {p.recipe.title}
                </Link>
                <span className="shrink-0 text-xs text-muted">{t.slots[p.slot]}</span>
              </div>
              <ul className="flex flex-col text-sm text-muted">
                {p.reasons.map((r, i) => (
                  <li key={i}>{reasonText(r)}</li>
                ))}
              </ul>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  aria-pressed={locked.includes(p.recipe.id)}
                  aria-label={
                    locked.includes(p.recipe.id)
                      ? t.unlockAria(p.recipe.title)
                      : t.lockAria(p.recipe.title)
                  }
                  onClick={() => toggleLock(p.recipe.id)}
                  className={chip(locked.includes(p.recipe.id))}
                >
                  {locked.includes(p.recipe.id) ? t.unlock : t.lock}
                </button>
                <button
                  type="button"
                  aria-label={t.swapAria(p.recipe.title)}
                  onClick={() => swap(p.recipe.id)}
                  className={`${pill} bg-white`}
                >
                  {t.swap}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {unfilled > 0 && menu.length > 0 && (
        <p className="text-sm text-muted">{t.noneFit(t.slots[missing[missing.length - 1]])}</p>
      )}
      {menu.length > 0 && saved > 0 && <p className="text-sm font-medium">{t.saves(saved)}</p>}
      <KitchenWarnings warnings={warnings} />
      {menu.length > 0 && !isDemo && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={why.status === "busy"}
            onClick={askWhy}
            className={`${pill} w-fit bg-white text-accent disabled:opacity-60`}
          >
            {why.status === "busy" ? t.whyBusy : t.why}
          </button>
          {why.status === "done" && <p className="text-sm leading-relaxed">{why.text}</p>}
          {why.status === "failed" && (
            <p role="alert" className="text-sm text-red-700">
              {t.whyFailed}
            </p>
          )}
        </div>
      )}

      {menu.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={addAll}
            className={`${pill} bg-accent text-white disabled:opacity-60`}
          >
            {busy ? t.adding : t.addAll}
          </button>
          {(locked.length > 0 || skip.length > 0) && (
            <button type="button" onClick={reset} className={`${pill} bg-white`}>
              {t.reset}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
