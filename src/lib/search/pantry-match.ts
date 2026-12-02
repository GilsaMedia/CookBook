import { DEFAULT_PANTRY } from "@/lib/shopping";
import { normalizeHebrew } from "@/lib/search/hebrew";
import type { RecipeCard } from "@/lib/recipes/types";

/**
 * "What can I make with…" (PRD §13.4): the recipes that use every
 * ingredient you name, those needing the fewest other purchases first.
 * Staples most kitchens have (oil, salt, flour…) don't count as missing.
 */

const staples = new Set(DEFAULT_PANTRY.map((p) => normalizeHebrew(p)));

/**
 * Two words are the same ingredient when one is the other plus at most a
 * short ending ("גזרים" / "גזר"). Looser fuzzy matching would call בצל and
 * בצק the same.
 */
function sameWord(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 3 && long.startsWith(short) && long.length - short.length <= 3;
}

/** The words typed, split on commas, "ו" lists and line breaks. */
export function parseHave(raw: string): string[] {
  return raw
    .split(/[,،\n]|\s+ו(?=\S)/)
    .map((t) => normalizeHebrew(t))
    .filter((t) => t.length >= 2);
}

/** Every word of the typed term is a word of the ingredient's name. */
const uses = (name: string, term: string) => {
  const words = name.split(" ").filter(Boolean);
  return term.split(" ").every((t) => words.some((w) => sameWord(w, t)));
};

export type Makeable = {
  recipe: RecipeCard;
  /** Ingredients to buy: not named, and not a staple. */
  missing: string[];
  /** How many of the recipe's ingredients (staples aside) you have. */
  have: number;
  total: number;
};

export function whatCanIMake(recipes: RecipeCard[], terms: string[]): Makeable[] {
  if (terms.length === 0) return [];
  const byTitle = new Intl.Collator("he").compare;
  const out: Makeable[] = [];
  for (const recipe of recipes) {
    const names = recipe.ingredientNames;
    // Every named ingredient must be in the recipe.
    if (!terms.every((t) => names.some((n) => uses(n, t)))) continue;
    const needed = names.filter((n) => !staples.has(n));
    const missing = needed.filter((n) => !terms.some((t) => uses(n, t)));
    out.push({ recipe, missing, have: needed.length - missing.length, total: needed.length });
  }
  return out.sort(
    (a, b) =>
      a.missing.length - b.missing.length ||
      b.have - a.have ||
      byTitle(a.recipe.title, b.recipe.title),
  );
}
