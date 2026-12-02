import { DEFAULT_PANTRY } from "@/lib/shopping";
import { normalizeHebrew } from "@/lib/search/hebrew";
import type { RecipeCard } from "@/lib/recipes/types";
import { courseOf, type Course } from "./courses";
import { fitsKitchen, type Kitchen } from "./kitchen";

/**
 * The rule-based menu builder (PRD §13.1). Given the dishes already in a
 * meal, a kind of meal and a limit on oven dishes, it completes the menu
 * from this book's recipes: missing courses first, no two heavy mains,
 * dishes that share ingredients, some that can be made ahead, never a recipe
 * with an excluded ingredient. Every pick says why. No AI, no randomness:
 * the same book and meal give the same menu, and "swap" moves to the next
 * best dish.
 */

export type MealKind = "friday" | "weekday" | "holiday";

/** What a kind of meal should hold; "side" is a course of its own here. */
export type Slot = Course | "side";

export const MEAL_KINDS: Record<MealKind, { slot: Slot; count: number }[]> = {
  friday: [
    { slot: "main", count: 1 },
    { slot: "first", count: 1 },
    { slot: "salad", count: 2 },
    { slot: "side", count: 1 },
    { slot: "dessert", count: 1 },
  ],
  weekday: [
    { slot: "main", count: 1 },
    { slot: "salad", count: 1 },
    { slot: "side", count: 1 },
  ],
  holiday: [
    { slot: "first", count: 1 },
    { slot: "main", count: 2 },
    { slot: "salad", count: 2 },
    { slot: "side", count: 1 },
    { slot: "dessert", count: 1 },
  ],
};

/** A main this long, or any main that needs the oven, counts as heavy. */
export const HEAVY_MINUTES = 75;

export type Candidate = RecipeCard;

export const slotOf = (r: Pick<RecipeCard, "dishRole" | "categoryName">): Slot | null =>
  r.dishRole === "side" ? "side" : courseOf({ dishRole: r.dishRole, category: r.categoryName });

export const isHeavy = (r: RecipeCard) =>
  slotOf(r) === "main" && (r.usesOven || (r.totalMinutes ?? 0) >= HEAVY_MINUTES);

const pantry = new Set(DEFAULT_PANTRY.map((p) => normalizeHebrew(p)));

/** The ingredients that make two dishes "share" a purchase: not staples at home. */
const shopping = (r: RecipeCard) => new Set(r.ingredientNames.filter((n) => !pantry.has(n)));

export type Reason =
  | { kind: "fills"; slot: Slot }
  | { kind: "shares"; count: number; names: string[] }
  | { kind: "ahead" }
  | { kind: "favorite" }
  | { kind: "kept" };

export type MenuPick = { recipe: Candidate; slot: Slot; reasons: Reason[] };

export type BuildInput = {
  recipes: Candidate[];
  /** Dishes already in the meal: they stay, and count toward what's needed. */
  base: Candidate[];
  kind: MealKind;
  /** At most this many dishes that need the oven, the meal's own included. */
  maxOven: number;
  /** The kitchen's ovens and burners: a dish that wouldn't fit is not suggested. */
  kitchen?: Kitchen;
  /** Suggested dishes to keep exactly as they are. */
  locked?: string[];
  /** Dishes to leave out (swapped away). */
  skip?: string[];
  favorites?: Set<string>;
  /** "לא עבד": left out unless nothing else fits. */
  didnt?: Set<string>;
};

/** Slots still empty after what the meal already has. */
export function missingSlots(base: Candidate[], kind: MealKind): Slot[] {
  const have = new Map<Slot, number>();
  for (const r of base) {
    const slot = slotOf(r);
    if (slot) have.set(slot, (have.get(slot) ?? 0) + 1);
  }
  const out: Slot[] = [];
  for (const { slot, count } of MEAL_KINDS[kind]) {
    for (let i = have.get(slot) ?? 0; i < count; i++) out.push(slot);
  }
  return out;
}

export function buildMenu(input: BuildInput): MenuPick[] {
  const { recipes, base, kind, maxOven } = input;
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const taken = new Set(base.map((r) => r.id));
  const skip = new Set(input.skip ?? []);
  const picks: MenuPick[] = [];

  const chosen = () => [...base, ...picks.map((p) => p.recipe)];
  const ovenCount = () => chosen().filter((r) => r.usesOven).length;
  const heavyCount = () => chosen().filter(isHeavy).length;
  const sharedWith = (r: RecipeCard) => {
    const mine = shopping(r);
    const have = new Set(chosen().flatMap((c) => [...shopping(c)]));
    return [...mine].filter((n) => have.has(n));
  };
  const allowed = (r: RecipeCard) =>
    r.warnings.length === 0 &&
    !taken.has(r.id) &&
    !skip.has(r.id) &&
    !picks.some((p) => p.recipe.id === r.id) &&
    (!r.usesOven || ovenCount() < maxOven) &&
    (!input.kitchen || fitsKitchen(chosen(), r, input.kitchen)) &&
    (!isHeavy(r) || heavyCount() === 0);

  // Locked dishes first: they hold their place whatever else changes.
  const slots = missingSlots(base, kind);
  for (const id of input.locked ?? []) {
    const r = byId.get(id);
    const slot = r && slotOf(r);
    if (!r || !slot || taken.has(id)) continue;
    const at = slots.indexOf(slot);
    if (at >= 0) slots.splice(at, 1);
    picks.push({ recipe: r, slot, reasons: [{ kind: "kept" }] });
  }

  // Fill the hardest slots first: mains, then the rest in menu order.
  const order: Slot[] = ["main", "first", "salad", "side", "dessert"];
  slots.sort((a, b) => order.indexOf(a) - order.indexOf(b));

  for (const slot of slots) {
    const pool = recipes.filter((r) => slotOf(r) === slot && allowed(r));
    const scored = pool.map((r) => {
      const shared = sharedWith(r);
      const aheadWanted = !chosen().some((c) => c.makeAhead);
      const score =
        shared.length * 3 +
        (r.makeAhead ? (aheadWanted ? 2 : 1) : 0) +
        (input.favorites?.has(r.id) ? 1 : 0) -
        (input.didnt?.has(r.id) ? 100 : 0);
      return { r, shared, score };
    });
    // Best score; ties go to the title in Hebrew order, so it never flickers.
    const collator = new Intl.Collator("he");
    scored.sort((a, b) => b.score - a.score || collator.compare(a.r.title, b.r.title));
    const best = scored[0];
    if (!best) continue;
    const reasons: Reason[] = [{ kind: "fills", slot }];
    if (best.shared.length > 0)
      reasons.push({ kind: "shares", count: best.shared.length, names: best.shared.slice(0, 4) });
    if (best.r.makeAhead) reasons.push({ kind: "ahead" });
    if (input.favorites?.has(best.r.id)) reasons.push({ kind: "favorite" });
    picks.push({ recipe: best.r, slot, reasons });
  }

  // Menu order: by slot, then as chosen.
  return picks.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
}

/** The shopping items a menu saves because dishes use the same ingredient. */
export function itemsSaved(menu: Candidate[]): number {
  const seen = new Map<string, number>();
  for (const r of menu) for (const n of shopping(r)) seen.set(n, (seen.get(n) ?? 0) + 1);
  return [...seen.values()].reduce((sum, n) => sum + (n > 1 ? n - 1 : 0), 0);
}
