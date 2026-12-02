"use client";

import { useEffect, useState } from "react";
import { he } from "@/i18n/he";
import { listVersions } from "@/lib/data/versions";
import type { RecipeVersion } from "@/lib/recipes/versions";

const t = he.meals.version;

/**
 * Which of your versions of a recipe a meal's dish uses: "המתכון" or one
 * of "הגרסה שלי". The meal's shopping list follows it. Shown only when you
 * have a version of this recipe (or the dish already uses one).
 */
export function DishVersion({
  recipeId,
  versionId,
  title,
  onChange,
}: {
  recipeId: string;
  versionId: string | null;
  title: string;
  onChange: (versionId: string | null) => void;
}) {
  const [versions, setVersions] = useState<RecipeVersion[] | null>(null);

  useEffect(() => {
    let live = true;
    listVersions(recipeId).then(
      (v) => live && setVersions(v),
      () => live && setVersions([]),
    );
    return () => {
      live = false;
    };
  }, [recipeId]);

  if (!versions || (versions.length === 0 && !versionId)) return null;

  // A version of someone else's isn't in the list; keep showing it as chosen.
  const known = versions.some((v) => v.id === versionId);

  return (
    <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
      {t.label}
      <select
        aria-label={t.aria(title)}
        value={versionId ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="h-11 rounded-xl bg-white px-2 text-base font-normal ring-1 ring-rule"
      >
        <option value="">{t.recipe}</option>
        {versionId && !known && <option value={versionId}>{t.someoneElses}</option>}
        {versions.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </select>
    </label>
  );
}
