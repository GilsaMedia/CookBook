import { supabase } from "@/lib/supabase/client";

/** Saves a recipe's tags (the owner's: RLS refuses anyone else). */
export async function saveTags(recipeId: string, tags: string[]) {
  const { error } = await supabase().from("recipes").update({ tags }).eq("id", recipeId);
  if (error) throw error;
}
