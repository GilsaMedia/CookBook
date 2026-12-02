import { indexedDbBackend, createStore } from "@/lib/offline";
import { supabase } from "@/lib/supabase/client";

/** The offline store, keyed to the signed-in user (read from the stored session, no network). */
export const offlineStore = createStore(indexedDbBackend, async () => {
  try {
    const { data } = await supabase().auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
});

export const LIBRARY_KEY = "library";
export const recipeKey = (id: string) => `recipe:${id}`;
