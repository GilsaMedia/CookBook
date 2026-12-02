"use client";

import { he } from "@/i18n/he";
import { MAX_SERVINGS, MIN_SERVINGS, stepServings } from "@/lib/recipes/scale";

const button =
  "press flex size-11 items-center justify-center rounded-full bg-white text-xl font-semibold ring-1 ring-rule disabled:opacity-40";

/**
 * "מספר מנות" with − and +. Starts from the recipe's own servings; a note
 * says what the original was once it's changed.
 */
export function ServingsStepper({
  value,
  original,
  onChange,
  large = false,
}: {
  value: number;
  original: number;
  onChange: (servings: number) => void;
  large?: boolean;
}) {
  return (
    <div role="group" aria-label={he.recipe.servingsStepper} className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        <span className={large ? "text-base font-semibold" : "text-sm font-semibold"}>
          {he.recipe.servingsStepper}
        </span>
        <button
          type="button"
          aria-label={he.recipe.servingsFewer}
          disabled={value <= MIN_SERVINGS}
          onClick={() => onChange(stepServings(value, -1))}
          className={button}
        >
          −
        </button>
        <output className="min-w-8 text-center text-lg font-bold tabular-nums">{value}</output>
        <button
          type="button"
          aria-label={he.recipe.servingsMore}
          disabled={value >= MAX_SERVINGS}
          onClick={() => onChange(stepServings(value, 1))}
          className={button}
        >
          +
        </button>
      </div>
      {Math.round(original) !== value && (
        <p className="text-xs text-muted">{he.recipe.servingsScaled(original)}</p>
      )}
    </div>
  );
}
