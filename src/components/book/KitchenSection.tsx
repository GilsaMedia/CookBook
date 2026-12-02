"use client";

import { useEffect, useState } from "react";
import { he } from "@/i18n/he";
import { getKitchen, saveKitchen } from "@/lib/data/kitchen";
import { DEFAULT_KITCHEN, type Kitchen } from "@/lib/meals/kitchen";

const t = he.kitchen;
const button =
  "press flex size-11 items-center justify-center rounded-full bg-white text-xl font-semibold ring-1 ring-rule disabled:opacity-40";

/** "המטבח שלי": ovens and burners, saved on every tap. */
export function KitchenSection({ bookId }: { bookId: string }) {
  const [kitchen, setKitchen] = useState<Kitchen>(DEFAULT_KITCHEN);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    getKitchen(bookId).then((k) => live && setKitchen(k));
    return () => {
      live = false;
    };
  }, [bookId]);

  async function change(next: Kitchen) {
    const before = kitchen;
    setKitchen(next);
    setError(false);
    try {
      await saveKitchen(bookId, next);
    } catch {
      setKitchen(before);
      setError(true);
    }
  }

  const row = (what: string, key: keyof Kitchen, min: number, max: number) => (
    <div className="flex items-center gap-3">
      <span className="min-w-20 text-base font-medium">{what}</span>
      <button
        type="button"
        aria-label={t.less(what)}
        disabled={kitchen[key] <= min}
        onClick={() => change({ ...kitchen, [key]: kitchen[key] - 1 })}
        className={button}
      >
        −
      </button>
      {/* A span, not <output>: output is a "status" live region, and this page has one message of its own. */}
      <span className="min-w-8 text-center text-lg font-bold tabular-nums">{kitchen[key]}</span>
      <button
        type="button"
        aria-label={t.more(what)}
        disabled={kitchen[key] >= max}
        onClick={() => change({ ...kitchen, [key]: kitchen[key] + 1 })}
        className={button}
      >
        +
      </button>
    </div>
  );

  return (
    <section aria-labelledby="kitchen" className="flex flex-col gap-3">
      <h2 id="kitchen" className="text-xl font-bold">
        {t.title}
      </h2>
      <p className="text-sm text-muted">{t.hint}</p>
      {row(t.ovens, "ovens", 1, 4)}
      {row(t.burners, "burners", 1, 8)}
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {t.failed}
        </p>
      )}
    </section>
  );
}
