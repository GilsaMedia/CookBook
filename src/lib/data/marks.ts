import { supabase } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/database.types";

export type Outcome = Database["public"]["Enums"]["recipe_outcome"];

/** What the signed-in person remembers about a recipe. */
export type Marks = {
  favorite: boolean;
  outcome: Outcome | null;
  note: string;
  cookedCount: number;
  lastCookedAt: string | null;
};

export const NO_MARKS: Marks = {
  favorite: false,
  outcome: null,
  note: "",
  cookedCount: 0,
  lastCookedAt: null,
};

type Row = Database["public"]["Tables"]["recipe_marks"]["Row"];

const toMarks = (r: Row): Marks => ({
  favorite: r.favorite,
  outcome: r.outcome,
  note: r.note,
  cookedCount: r.cooked_count,
  lastCookedAt: r.last_cooked_at,
});

/** The person's marks on one recipe (RLS: their own only). */
export async function getMarks(recipeId: string): Promise<Marks> {
  const { data, error } = await supabase()
    .from("recipe_marks")
    .select("*")
    .eq("recipe_id", recipeId)
    .maybeSingle();
  if (error) throw error;
  return data ? toMarks(data) : NO_MARKS;
}

/** Saves one change, creating the row on first use. */
export async function saveMarks(
  recipeId: string,
  patch: Partial<Pick<Marks, "favorite" | "outcome" | "note">>,
) {
  const db = supabase();
  const { data: recipe, error: rErr } = await db
    .from("recipes")
    .select("book_id")
    .eq("id", recipeId)
    .single();
  if (rErr) throw rErr;
  const { error } = await db
    .from("recipe_marks")
    .upsert(
      { recipe_id: recipeId, book_id: recipe.book_id, ...patch },
      { onConflict: "user_id,recipe_id" },
    );
  if (error) throw error;
}

/** "בישלתי": one more cook, counted on the server. */
export async function markCooked(recipeId: string): Promise<Marks> {
  const { data, error } = await supabase().rpc("mark_cooked", { p_recipe: recipeId });
  if (error) throw error;
  return toMarks(data);
}

/** The recipes in a book the person hearted, and the ones that didn't work out. */
export async function listMarked(
  bookId: string,
): Promise<{ favorites: Set<string>; didnt: Set<string> }> {
  const { data, error } = await supabase()
    .from("recipe_marks")
    .select("recipe_id, favorite, outcome")
    .eq("book_id", bookId);
  if (error) throw error;
  const rows = data ?? [];
  return {
    favorites: new Set(rows.filter((r) => r.favorite).map((r) => r.recipe_id)),
    didnt: new Set(rows.filter((r) => r.outcome === "didnt").map((r) => r.recipe_id)),
  };
}
