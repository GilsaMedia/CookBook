"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { he } from "@/i18n/he";
import type { RecipeCard } from "@/lib/recipes/types";
import { parseHave, whatCanIMake } from "@/lib/search/pantry-match";

const t = he.library.pantry;
const SHOWN = 12;

/**
 * "מה אפשר להכין?": type what's in the fridge, get the book's recipes that
 * use all of it, those needing the fewest other purchases first.
 */
export function WhatCanIMake({ recipes }: { recipes: RecipeCard[] }) {
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState("");
  const terms = useMemo(() => parseHave(raw), [raw]);
  const found = useMemo(() => (open ? whatCanIMake(recipes, terms) : []), [open, recipes, terms]);

  return (
    <section className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="press flex h-11 w-fit items-center rounded-full bg-white px-4 text-sm font-semibold text-accent ring-1 ring-rule"
      >
        {open ? t.close : t.open}
      </button>
      {open && (
        <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-rule">
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t.label}
            <input
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder={t.placeholder}
              className="h-12 rounded-xl bg-paper px-3 text-base font-normal ring-1 ring-rule"
            />
          </label>
          {terms.length > 0 && found.length === 0 && (
            <p role="status" className="text-sm text-muted">
              {t.none}
            </p>
          )}
          {found.length > 0 && (
            <ul aria-label={t.results} className="flex flex-col divide-y divide-rule">
              {found.slice(0, SHOWN).map((m) => (
                <li key={m.recipe.id} className="flex flex-col gap-0.5 py-2">
                  <Link
                    href={`/recipe?id=${m.recipe.id}`}
                    className="text-base font-semibold underline-offset-4 hover:underline"
                  >
                    {m.recipe.title}
                  </Link>
                  <span className="text-sm text-muted">
                    {m.missing.length === 0
                      ? t.allHere
                      : t.missing(m.have, m.total, m.missing.slice(0, 3).join(", "))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {found.length > SHOWN && (
            <p className="text-sm text-muted">{t.more(found.length - SHOWN)}</p>
          )}
        </div>
      )}
    </section>
  );
}
