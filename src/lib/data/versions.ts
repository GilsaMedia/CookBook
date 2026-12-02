import { supabase } from "@/lib/supabase/client";
import {
  parseIngredients,
  parseSteps,
  type RecipeVersion,
  type VersionIngredient,
  type VersionStep,
} from "@/lib/recipes/versions";

const COLUMNS =
  "id, recipe_id, name, source_credit, ingredients, steps, is_default, proposed_at, decision, decision_note";

function toVersion(row: {
  id: string;
  recipe_id: string;
  name: string;
  source_credit: string | null;
  ingredients: unknown;
  steps: unknown;
  is_default: boolean;
  proposed_at: string | null;
  decision: string | null;
  decision_note: string | null;
}): RecipeVersion {
  return {
    id: row.id,
    recipeId: row.recipe_id,
    name: row.name,
    sourceCredit: row.source_credit,
    ingredients: parseIngredients(row.ingredients),
    steps: parseSteps(row.steps),
    isDefault: row.is_default,
    proposedAt: row.proposed_at,
    decision: row.decision === "accepted" || row.decision === "declined" ? row.decision : null,
    decisionNote: row.decision_note,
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

/** Sends a version to the book's owner (contributors only), or sends it again. */
export async function proposeVersion(id: string) {
  const { error } = await supabase()
    .from("recipe_versions")
    .update({ proposed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

/** Takes a proposal back. */
export async function withdrawProposal(id: string) {
  const { error } = await supabase()
    .from("recipe_versions")
    .update({ proposed_at: null })
    .eq("id", id);
  if (error) throw error;
}

export type Proposal = {
  id: string;
  name: string;
  recipeId: string;
  recipeTitle: string;
  author: string | null;
  proposedAt: string;
  ingredients: number;
  steps: number;
};

/** The proposals waiting for the owner's answer. */
export async function listProposals(bookId: string): Promise<Proposal[]> {
  const { data, error } = await supabase()
    .from("recipe_versions")
    .select(
      "id, name, recipe_id, proposed_at, ingredients, steps, recipes(title), profiles!recipe_versions_user_id_fkey(display_name, email)",
    )
    .eq("book_id", bookId)
    .not("proposed_at", "is", null)
    .is("decision", null)
    .order("proposed_at");
  if (error) throw error;
  return data.map((v) => ({
    id: v.id,
    name: v.name,
    recipeId: v.recipe_id,
    recipeTitle: v.recipes?.title ?? "",
    author: v.profiles?.display_name || v.profiles?.email || null,
    proposedAt: v.proposed_at!,
    ingredients: parseIngredients(v.ingredients).length,
    steps: parseSteps(v.steps).length,
  }));
}

export async function acceptProposal(id: string) {
  const { error } = await supabase().rpc("accept_version_proposal", { p_version: id });
  if (error) throw error;
}

export async function declineProposal(id: string, note: string) {
  const { error } = await supabase().rpc("decline_version_proposal", {
    p_version: id,
    p_note: note,
  });
  if (error) throw error;
}
