import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase/client";

export type LinkCheck = { checked: number; broken: number };

/**
 * The owner's "check the source links": the `check-links` Edge Function
 * checks 15 recipes at a time; this asks again until none are left.
 * `onProgress` hears the running totals.
 */
export async function checkSourceLinks(
  bookId: string,
  onProgress?: (total: LinkCheck) => void,
): Promise<LinkCheck> {
  const total: LinkCheck = { checked: 0, broken: 0 };
  for (let round = 0; round < 40; round++) {
    const { data, error } = await supabase().functions.invoke("check-links", { body: { bookId } });
    if (error) {
      if (error instanceof FunctionsHttpError) throw new Error(String(error.context.status));
      throw error;
    }
    total.checked += data.checked ?? 0;
    total.broken += data.broken ?? 0;
    onProgress?.({ ...total });
    if (!data.checked || !data.remaining) break;
  }
  return total;
}
