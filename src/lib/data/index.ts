import { isDemo } from "@/lib/demo";
import { knownOffline, looksOffline } from "@/lib/offline";
import type { Library, RecipeDetail } from "@/lib/recipes/types";
import { assembleLibrary, assembleRecipe } from "./assemble";
import { SAMPLE_BOOK_NAME, sampleRows } from "./sample";

function demoLibrary(): Library {
  const rows = sampleRows();
  return assembleLibrary({ bookName: SAMPLE_BOOK_NAME, ...rows });
}

function demoRecipe(id: string): RecipeDetail | null {
  const rows = sampleRows();
  const recipe = rows.recipes.find((r) => r.id === id);
  if (!recipe) return null;
  return assembleRecipe({
    recipe,
    categoryName: rows.categories.find((c) => c.id === recipe.category_id)?.name ?? null,
    ingredients: rows.ingredients.filter((i) => i.recipe_id === id),
    steps: rows.steps.filter((s) => s.recipe_id === id),
    exclusions: rows.exclusions,
    imageUrl: rows.images.get(id) ?? null,
    imageCredit: rows.credits.get(id) ?? null,
  });
}

/** The current book's library: Supabase, or the sample book in demo mode. */
export async function getLibrary(): Promise<Library> {
  if (isDemo) return demoLibrary();
  const { supabaseLibrary } = await import("./supabase");
  const { offlineStore, LIBRARY_KEY } = await import("./offline-cache");
  // The browser already knows there's no connection: don't wait for the
  // requests (the client retries failed ones for several seconds).
  if (knownOffline()) {
    const kept = await offlineStore.load<Library>(LIBRARY_KEY);
    if (kept) return { ...kept.data, offlineSavedAt: kept.savedAt };
  }
  try {
    const library = await supabaseLibrary();
    // Kept for the next time there's no signal (only for this user).
    if (library.bookId) void offlineStore.save(LIBRARY_KEY, library);
    return library;
  } catch (e) {
    if (!looksOffline(e)) throw e;
    const kept = await offlineStore.load<Library>(LIBRARY_KEY);
    if (!kept) throw e;
    return { ...kept.data, offlineSavedAt: kept.savedAt };
  }
}

/** One recipe, or null if it doesn't exist or the user can't see it. */
export async function getRecipe(id: string): Promise<RecipeDetail | null> {
  if (isDemo) return demoRecipe(id);
  const { supabaseRecipe } = await import("./supabase");
  const { offlineStore, recipeKey } = await import("./offline-cache");
  if (knownOffline()) {
    const kept = await offlineStore.load<RecipeDetail>(recipeKey(id));
    if (kept) return { ...kept.data, offlineSavedAt: kept.savedAt };
  }
  try {
    const recipe = await supabaseRecipe(id);
    if (recipe) void offlineStore.save(recipeKey(id), recipe);
    return recipe;
  } catch (e) {
    if (!looksOffline(e)) throw e;
    const kept = await offlineStore.load<RecipeDetail>(recipeKey(id));
    if (!kept) throw e;
    return { ...kept.data, offlineSavedAt: kept.savedAt };
  }
}

/**
 * "שמירה לשימוש בלי אינטרנט": loads every recipe of the book (the library
 * first) so they're kept on this device. Four at a time; `onProgress` hears
 * how many are done. Resolves with how many were saved.
 */
export async function downloadBook(onProgress: (done: number, total: number) => void) {
  const { supabaseLibrary } = await import("./supabase");
  const { offlineStore, LIBRARY_KEY } = await import("./offline-cache");
  const library = await supabaseLibrary();
  await offlineStore.save(LIBRARY_KEY, library);
  const ids = library.recipes.map((r) => r.id);
  let done = 0;
  onProgress(0, ids.length);
  for (let i = 0; i < ids.length; i += 4) {
    await Promise.all(
      ids.slice(i, i + 4).map(async (id) => {
        await getRecipe(id);
        onProgress(++done, ids.length);
      }),
    );
  }
  return ids.length;
}
