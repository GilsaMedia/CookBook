import { supabase } from "@/lib/supabase/client";

const BUCKET = "recipe-images";

function toBlob(base64: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/jpeg" });
}

async function signed(path: string) {
  const { data, error } = await supabase().storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error || !data) throw error ?? new Error("no url");
  return data.signedUrl;
}

/** Removes every photo of a recipe (rows first, then the files). */
export async function removeRecipePhotos(recipeId: string) {
  const db = supabase();
  const { data, error } = await db
    .from("recipe_images")
    .select("id, storage_path")
    .eq("recipe_id", recipeId);
  if (error) throw error;
  if (!data?.length) return;
  const { error: delErr } = await db
    .from("recipe_images")
    .delete()
    .in(
      "id",
      data.map((r) => r.id),
    );
  if (delErr) throw delErr;
  // The rows are gone; a file that lingers is harmless, so don't fail on it.
  await db.storage.from(BUCKET).remove(data.map((r) => r.storage_path));
}

/**
 * Makes a JPEG (base64) the recipe's only photo. The new file goes up first,
 * so a failed upload leaves the old photo alone. Returns a link to show it.
 */
export async function replaceRecipePhoto(bookId: string, recipeId: string, base64: string) {
  const db = supabase();
  const path = `${bookId}/${recipeId}/${crypto.randomUUID()}.jpg`;
  const up = await db.storage
    .from(BUCKET)
    .upload(path, toBlob(base64), { contentType: "image/jpeg" });
  if (up.error) throw up.error;
  try {
    await removeRecipePhotos(recipeId);
    const { error } = await db
      .from("recipe_images")
      .insert({ recipe_id: recipeId, book_id: bookId, storage_path: path, position: 0 });
    if (error) throw error;
  } catch (e) {
    await db.storage.from(BUCKET).remove([path]);
    throw e;
  }
  return signed(path);
}
