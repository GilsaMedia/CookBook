import { supabase } from "@/lib/supabase/client";

/**
 * The signed-in user's id, from the stored session (no request). For
 * filtering to the user's own rows; RLS still decides what they may see.
 */
export async function myId(): Promise<string | null> {
  const { data } = await supabase().auth.getSession();
  return data.session?.user.id ?? null;
}
