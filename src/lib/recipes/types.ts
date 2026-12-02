import type { Diet } from "@/lib/recipes/diet";
import type { Database } from "@/lib/supabase/database.types";

export type DishRole = Database["public"]["Enums"]["dish_role"];

/** A category chip in the library, with how many visible recipes it holds. */
export type CategorySummary = {
  id: string;
  name: string;
  count: number;
};

/** What a library card needs. */
export type RecipeCard = {
  id: string;
  title: string;
  categoryId: string | null;
  categoryName: string | null;
  /** prep + cook, in minutes; null when neither is known. */
  totalMinutes: number | null;
  imageUrl: string | null;
  /** Normalized title + ingredient names (see `normalizeHebrew`). */
  searchText: string;
  /** Excluded ingredients this recipe contains (§10). Empty when none. */
  warnings: string[];
  /** Normalized canonical ingredient names, for duplicate checks on import. */
  ingredientNames: string[];
  sourceUrl: string | null;
  /** Labels such as "שותף מגיל" (a recipe someone shared). */
  tags: string[];
  dishRole: DishRole | null;
  /** Needs the oven, and can be made a day ahead (menu builder, PRD §13.5). */
  usesOven: boolean;
  /** Oven temperature in °C, when it has one. */
  ovenTemp: number | null;
  usesStovetop: boolean;
  /** Hands-on minutes (not waiting time), when known. */
  activeMinutes: number | null;
  makeAhead: boolean;
  /** Diets its ingredients fit (an estimate; see diet.ts). */
  diets: Diet[];
  /** When it was added to the book (ISO), for "נוספו לאחרונה". */
  createdAt: string | null;
};

export type RecipeIngredient = {
  id: string;
  displayText: string;
  /** The ingredient's plain Hebrew name, for linking it to steps. */
  canonicalName?: string | null;
  optional: boolean;
};

export type RecipeStep = {
  id: string;
  text: string;
};

/** Attribution for a photo that isn't the family's own (e.g. the demo's Commons photos). */
export type ImageCredit = { author: string; license: string; sourceUrl: string };

/** Everything the recipe page shows. */
export type RecipeDetail = Omit<
  RecipeCard,
  "searchText" | "ingredientNames" | "sourceUrl" | "createdAt"
> & {
  imageCredit: ImageCredit | null;
  sourceName: string | null;
  sourceUrl: string | null;
  /** Whether the source page opened when last checked (null: not checked). */
  sourceOk?: boolean | null;
  sourceCheckedAt?: string | null;
  servings: number | null;
  cuisine: string | null;
  dishRole: DishRole | null;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  /** The recipe's book (absent in the demo). */
  bookId?: string;
  /** Shown from the copy kept on this device (no connection); when it was saved (ISO). */
  offlineSavedAt?: string;
};

export type Library = {
  bookName: string | null;
  /** The book shown (null in the demo), and whether the user owns it. */
  bookId?: string | null;
  isOwner?: boolean;
  /** Shown from the copy kept on this device (no connection); when it was saved (ISO). */
  offlineSavedAt?: string;
  categories: CategorySummary[];
  recipes: RecipeCard[];
};

/** An exclusion rule from the `preferences` table. */
export type Exclusion = {
  scope: Database["public"]["Enums"]["preference_scope"];
  categoryId: string | null;
  recipeId: string | null;
  ingredients: string[];
};
