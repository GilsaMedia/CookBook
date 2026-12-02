import type { RecipeDetail } from "@/lib/recipes/types";

/** One ingredient line of a stored version (the recipe's row, copied whole). */
export type VersionIngredient = {
  id: string;
  display_text: string;
  quantity: number | null;
  unit: "g" | "ml" | "unit" | null;
  canonical_name: string | null;
  section: string;
  optional: boolean;
};

export type VersionStep = { id: string; text: string };

/** A version as the app uses it. */
export type RecipeVersion = {
  id: string;
  recipeId: string;
  name: string;
  sourceCredit: string | null;
  ingredients: VersionIngredient[];
  steps: VersionStep[];
  isDefault: boolean;
  /** Sent to the owner (ISO), and their answer, if any. */
  proposedAt: string | null;
  decision: "accepted" | "declined" | null;
  decisionNote: string | null;
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Stored JSON back to lines, dropping anything malformed instead of throwing. */
export function parseIngredients(json: unknown): VersionIngredient[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((raw): VersionIngredient[] => {
    if (!isObject(raw) || typeof raw.id !== "string" || typeof raw.display_text !== "string")
      return [];
    const unit = raw.unit === "g" || raw.unit === "ml" || raw.unit === "unit" ? raw.unit : null;
    return [
      {
        id: raw.id,
        display_text: raw.display_text,
        quantity: typeof raw.quantity === "number" ? raw.quantity : null,
        unit,
        canonical_name: typeof raw.canonical_name === "string" ? raw.canonical_name : null,
        section: typeof raw.section === "string" ? raw.section : "other",
        optional: raw.optional === true,
      },
    ];
  });
}

export function parseSteps(json: unknown): VersionStep[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((raw): VersionStep[] =>
    isObject(raw) && typeof raw.id === "string" && typeof raw.text === "string"
      ? [{ id: raw.id, text: raw.text }]
      : [],
  );
}

/**
 * The recipe as a version shows it: the version's ingredients and steps,
 * the recipe's title, photo and the rest. The credit says where it came from.
 */
export function applyVersion(recipe: RecipeDetail, version: RecipeVersion | null): RecipeDetail {
  if (!version) return recipe;
  return {
    ...recipe,
    sourceName: version.sourceCredit ?? recipe.sourceName,
    ingredients: version.ingredients.map((i) => ({
      id: i.id,
      displayText: i.display_text,
      canonicalName: i.canonical_name,
      optional: i.optional,
    })),
    steps: version.steps.map((s) => ({ id: s.id, text: s.text })),
  };
}

/** The version to open with: the one asked for, else the person's default. */
export function pickVersion(
  versions: RecipeVersion[],
  asked: string | null | undefined,
): RecipeVersion | null {
  if (asked === "original") return null;
  return versions.find((v) => v.id === asked) ?? versions.find((v) => v.isDefault) ?? null;
}

/** "מקור: <source> · גרסה של <name>"-style credit kept on a new version. */
export function creditFor(recipe: Pick<RecipeDetail, "sourceName" | "sourceUrl">): string | null {
  return recipe.sourceName ?? recipe.sourceUrl ?? null;
}
