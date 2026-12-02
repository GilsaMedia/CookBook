import type { RecipeCard } from "@/lib/recipes/types";

/**
 * "המטבח שלי" (Phase 3): what a kitchen can cook at once. Two dishes can
 * share an oven when their temperatures are close; a dish needs a burner
 * while it's on the stove. The menu builder avoids clashes, and the meal
 * screen names the ones a meal has.
 */

export type Kitchen = { ovens: number; burners: number };
export const DEFAULT_KITCHEN: Kitchen = { ovens: 1, burners: 4 };

/** Dishes within this many °C can bake together (you can nudge a oven by that much). */
export const OVEN_TOLERANCE = 25;
/** Hands-on minutes beyond which a meal is a lot of work for one cook. */
export const HEAVY_LOAD_MINUTES = 150;

type Dish = Pick<
  RecipeCard,
  "title" | "usesOven" | "ovenTemp" | "usesStovetop" | "activeMinutes" | "makeAhead"
>;

/**
 * How many ovens the dishes need if each oven holds dishes within
 * OVEN_TOLERANCE of each other. A dish with no temperature joins any oven.
 */
export function ovensNeeded(dishes: Dish[]): number {
  const baking = dishes.filter((d) => d.usesOven);
  if (baking.length === 0) return 0;
  const temps = baking
    .map((d) => d.ovenTemp)
    .filter((t): t is number => t !== null)
    .sort((a, b) => a - b);
  if (temps.length === 0) return 1;
  let groups = 0;
  let start = -Infinity;
  for (const t of temps) {
    if (t - start > OVEN_TOLERANCE) {
      groups++;
      start = t;
    }
  }
  return groups;
}

export type KitchenWarning =
  | { kind: "oven"; titles: string[]; temps: number[]; have: number; need: number }
  | { kind: "burners"; titles: string[]; have: number }
  | { kind: "load"; minutes: number; ahead: string[] };

/** The clashes and overloads a set of dishes has in this kitchen. */
export function kitchenWarnings(
  dishes: Dish[],
  kitchen: Kitchen = DEFAULT_KITCHEN,
): KitchenWarning[] {
  const out: KitchenWarning[] = [];

  const need = ovensNeeded(dishes);
  if (need > kitchen.ovens) {
    const baking = dishes.filter((d) => d.usesOven);
    out.push({
      kind: "oven",
      titles: baking.map((d) => d.title),
      temps: [
        ...new Set(baking.map((d) => d.ovenTemp).filter((t): t is number => t !== null)),
      ].sort((a, b) => a - b),
      have: kitchen.ovens,
      need,
    });
  }

  const stove = dishes.filter((d) => d.usesStovetop);
  if (stove.length > kitchen.burners) {
    out.push({ kind: "burners", titles: stove.map((d) => d.title), have: kitchen.burners });
  }

  const minutes = dishes.reduce((sum, d) => sum + (d.activeMinutes ?? 0), 0);
  if (minutes > HEAVY_LOAD_MINUTES) {
    out.push({
      kind: "load",
      minutes,
      // Dishes that can be made a day before take the load off the day itself.
      ahead: dishes.filter((d) => d.makeAhead).map((d) => d.title),
    });
  }
  return out;
}

/** Whether adding `dish` to `chosen` keeps the meal within the kitchen's ovens and burners. */
export function fitsKitchen(chosen: Dish[], dish: Dish, kitchen: Kitchen): boolean {
  const all = [...chosen, dish];
  if (ovensNeeded(all) > kitchen.ovens) return false;
  return all.filter((d) => d.usesStovetop).length <= kitchen.burners;
}
