"use client";

import { useEffect, useState } from "react";
import { he } from "@/i18n/he";
import { getMarks, NO_MARKS, saveMarks, type Marks, type Outcome } from "@/lib/data/marks";

const t = he.recipe.marks;
const pill =
  "press flex h-11 items-center rounded-full px-4 text-sm font-semibold ring-1 ring-rule";

/**
 * "הזיכרון שלי": a heart, "עבד / לא עבד", a note and how often it was
 * cooked. Private to the person. Each change saves at once.
 */
export function MarksPanel({ recipeId }: { recipeId: string }) {
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    getMarks(recipeId).then(
      (m) => {
        if (!live) return;
        setMarks(m);
        setLoaded(true);
      },
      // Not migrated yet, or offline: the recipe stays readable without it.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [recipeId]);

  if (!loaded) return null;

  async function change(patch: Partial<Pick<Marks, "favorite" | "outcome" | "note">>) {
    const before = marks;
    setMarks({ ...marks, ...patch });
    setError(false);
    try {
      await saveMarks(recipeId, patch);
    } catch {
      setMarks(before);
      setError(true);
    }
  }

  const outcome = (value: Outcome) => (
    <button
      type="button"
      aria-pressed={marks.outcome === value}
      onClick={() => change({ outcome: marks.outcome === value ? null : value })}
      className={`${pill} ${marks.outcome === value ? "bg-accent text-white" : "bg-white"}`}
    >
      {value === "worked" ? t.worked : t.didnt}
    </button>
  );

  return (
    <section aria-label={t.label} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={marks.favorite}
          aria-label={marks.favorite ? t.unfavorite : t.favorite}
          onClick={() => change({ favorite: !marks.favorite })}
          className={`${pill} gap-1.5 ${marks.favorite ? "bg-accent text-white" : "bg-white"}`}
        >
          <span aria-hidden="true">{marks.favorite ? "♥" : "♡"}</span>
          {t.favorite}
        </button>
        {outcome("worked")}
        {outcome("didnt")}
        <span className="text-sm text-muted">
          {marks.cookedCount > 0 ? t.cooked(marks.cookedCount) : t.neverCooked}
        </span>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t.note}
        <textarea
          key={loaded ? "loaded" : "loading"}
          defaultValue={marks.note}
          rows={2}
          maxLength={2000}
          placeholder={t.notePlaceholder}
          onBlur={(e) => {
            if (e.target.value !== marks.note) void change({ note: e.target.value });
          }}
          className="w-full rounded-xl bg-white px-3 py-2 text-base font-normal ring-1 ring-rule"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t.failed}
        </p>
      )}
    </section>
  );
}
