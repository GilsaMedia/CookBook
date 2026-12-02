import { supabase } from "@/lib/supabase/client";
import { DEFAULT_KITCHEN, type Kitchen } from "@/lib/meals/kitchen";

/** The book's ovens and burners; the default kitchen when the columns aren't there yet. */
export async function getKitchen(bookId: string): Promise<Kitchen> {
  const { data, error } = await supabase()
    .from("books")
    .select("ovens, burners")
    .eq("id", bookId)
    .maybeSingle();
  if (error || !data) return DEFAULT_KITCHEN;
  return { ovens: data.ovens, burners: data.burners };
}

/** The owner's change, saved at once (RLS refuses anyone else). */
export async function saveKitchen(bookId: string, kitchen: Kitchen) {
  const { error } = await supabase().from("books").update(kitchen).eq("id", bookId);
  if (error) throw error;
}
