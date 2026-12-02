import { supabase } from "@/lib/supabase/client";
import {
  parseIngredients,
  parseSteps,
  type RecipeVersion,
  type VersionIngredient,
  type VersionStep,
} from "@/lib/recipes/versions";

const COLUMNS = "id, recipe_id, name, source_credit, ingredients, steps, is_default";

function toVersion(row: {
  id: string;
  recipe_id: string;
  name: string;
  source_credit: string | null;
  ingredients: unknown;
  steps: unknown;
  is_default: boolean;
}): RecipeVersion {
  return {
    id: row.id,
    recipeId: row.recipe_id,
    name: row.name,
    sourceCredit: row.source_credit,
    ingredients: parseIngredients(row.ingredients),
    steps: parseSteps(row.steps),
    isDefault: row.is_default,
  };
}

/** The signed-in user's versions of a recipe (RLS: their own only), oldest first. */
export async function listVersions(recipeId: string): Promise<RecipeVersion[]> {
  const { data, error } = await supabase()
    .from("recipe_versions")
    .select(COLUMNS)
    .eq("recipe_id", recipeId)
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map(toVersion);
}

/** A new version: a copy of the recipe's ingredients and steps, credited to its source. */
export async function createVersion(recipeId: string, name: string): Promise<RecipeVersion> {
  const db = supabase();
  const [recipe, ingredients, steps] = await Promise.all([
    db.from("recipes").select("book_id, source_name, source_url").eq("id", recipeId).single(),
    db
      .from("ingredients")
      .select("id, display_text, quantity, unit, canonical_name, section, optional, position")
      .eq("recipe_id", recipeId)
      .order("position"),
    db.from("steps").select("id, text, position").eq("recipe_id", recipeId).order("position"),
  ]);
  for (const r of [recipe, ingredients, steps]) if (r.error) throw r.error;
  const copiedIngredients: VersionIngredient[] = (ingredients.data ?? []).map((i) => ({
    id: i.id,
    display_text: i.display_text,
    quantity: i.quantity,
    unit: i.unit,
    canonical_name: i.canonical_name,
    section: i.section,
    optional: i.optional,
  }));
  const copiedSteps: VersionStep[] = (steps.data ?? []).map((s) => ({ id: s.id, text: s.text }));
  const { data, error } = await db
    .from("recipe_versions")
    .insert({
      recipe_id: recipeId,
      book_id: recipe.data!.book_id,
      name,
      source_credit: recipe.data!.source_name ?? recipe.data!.source_url,
      ingredients: copiedIngredients,
      steps: copiedSteps,
    })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return toVersion(data);
}

/** Saves what was edited, at once (no draft state). */
export async function saveVersion(
  id: string,
  patch: { name?: string; ingredients?: VersionIngredient[]; steps?: VersionStep[] },
) {
  const { error } = await supabase().from("recipe_versions").update(patch).eq("id", id);
  if (error) throw error;
}

/** Makes this the default version (and clears the previous one). */
export async function makeDefault(id: string) {
  const { error } = await supabase().rpc("version_set_default", { p_version: id });
  if (error) throw error;
}

/** Stops a version being the default, so the recipe itself opens again. */
export async function clearDefault(id: string) {
  const { error } = await supabase()
    .from("recipe_versions")
    .update({ is_default: false })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteVersion(id: string) {
  const { error } = await supabase().from("recipe_versions").delete().eq("id", id);
  if (error) throw error;
}
