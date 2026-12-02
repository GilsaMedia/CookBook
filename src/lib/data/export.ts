import { supabase } from "@/lib/supabase/client";
import { IMAGE_LINK_SECONDS, buildBackup, type Backup, type BackupRows } from "@/lib/export";
import { importSourceImage, type CurrentBook } from "./book";
import { parseIngredients, parseSteps } from "@/lib/recipes/versions";
import { allRows } from "./paged";

const IMAGE_BUCKET = "recipe-images";

/**
 * The whole book as an export: every recipe the user can see in it (an
 * owner sees them all), with photo links signed for 7 days.
 */
export async function exportBook(book: { id: string; name: string }): Promise<Backup> {
  const db = supabase();
  const [categories, recipes, ingredients, steps, images] = await Promise.all([
    allRows((a, b) =>
      db
        .from("categories")
        .select("id, name, position")
        .eq("book_id", book.id)
        .order("id")
        .range(a, b),
    ),
    allRows((a, b) =>
      db
        .from("recipes")
        .select(
          "id, title, category_id, status, source_name, source_url, servings, prep_time, cook_time, active_minutes, dish_role, cuisine, uses_oven, oven_temp, uses_stovetop, make_ahead, tags, created_at",
        )
        .eq("book_id", book.id)
        .order("id")
        .range(a, b),
    ),
    allRows((a, b) =>
      db
        .from("ingredients")
        .select(
          "recipe_id, position, display_text, quantity, unit, canonical_name, section, optional",
        )
        .eq("book_id", book.id)
        .order("id")
        .range(a, b),
    ),
    allRows((a, b) =>
      db
        .from("steps")
        .select("recipe_id, position, text")
        .eq("book_id", book.id)
        .order("id")
        .range(a, b),
    ),
    allRows((a, b) =>
      db
        .from("recipe_images")
        .select("recipe_id, position, storage_path, credit_name, credit_url")
        .eq("book_id", book.id)
        .order("id")
        .range(a, b),
    ),
  ]);

  // The person's own versions and marks. Without the tables (not migrated
  // yet) the book still exports.
  const [versions, marks] = await Promise.all([
    db
      .from("recipe_versions")
      .select("recipe_id, name, source_credit, is_default, ingredients, steps")
      .eq("book_id", book.id)
      .then((r) => (r.error ? [] : (r.data ?? []))),
    db
      .from("recipe_marks")
      .select("recipe_id, favorite, outcome, note, cooked_count, last_cooked_at")
      .eq("book_id", book.id)
      .then((r) => (r.error ? [] : (r.data ?? []))),
  ]);

  const signed = new Map<string, string>();
  const paths = images.map((i) => i.storage_path);
  for (let i = 0; i < paths.length; i += 100) {
    const { data } = await db.storage
      .from(IMAGE_BUCKET)
      .createSignedUrls(paths.slice(i, i + 100), IMAGE_LINK_SECONDS);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }

  const rows: BackupRows = {
    bookName: book.name,
    categories,
    recipes,
    ingredients,
    steps,
    images: images.map(({ storage_path, ...i }) => ({
      ...i,
      url: signed.get(storage_path) ?? null,
    })),
    versions: versions.map((v) => ({
      ...v,
      ingredients: parseIngredients(v.ingredients),
      steps: parseSteps(v.steps),
    })),
    marks: marks.map((m) => ({ ...m, outcome: m.outcome })),
  };
  return buildBackup(rows);
}

/**
 * Adds an export's recipes to a book (the owner's): its categories by name,
 * then recipes with their ingredients and steps, 50 at a time, then the
 * photos, best effort (their links work for 7 days). Recipes already in the
 * book are not compared: restoring twice adds them twice.
 */
export async function restoreBackup(
  book: CurrentBook,
  backup: Backup,
  onProgress: (done: number, total: number) => void,
): Promise<{ recipes: number; photos: number }> {
  const db = supabase();

  const categoryId = new Map(book.categories.map((c) => [c.name, c.id]));
  const missing = [
    ...new Set([
      ...backup.book.categories,
      ...backup.recipes.map((r) => r.category).filter((c): c is string => !!c),
    ]),
  ].filter((name) => !categoryId.has(name));
  if (missing.length) {
    const start = book.categories.length + 1;
    const { data, error } = await db
      .from("categories")
      .insert(missing.map((name, i) => ({ book_id: book.id, name, position: start + i })))
      .select("id, name");
    if (error) throw error;
    for (const c of data) categoryId.set(c.name, c.id);
  }

  const toSave = backup.recipes.map((r) => ({ ...r, newId: crypto.randomUUID() }));
  const total = toSave.length;
  for (let i = 0; i < total; i += 50) {
    const chunk = toSave.slice(i, i + 50);
    const { error } = await db.from("recipes").insert(
      chunk.map((r) => ({
        id: r.newId,
        book_id: book.id,
        category_id: r.category ? (categoryId.get(r.category) ?? null) : null,
        title: r.title,
        status: r.status,
        source_name: r.source_name,
        source_url: r.source_url,
        servings: r.servings,
        prep_time: r.prep_time,
        cook_time: r.cook_time,
        active_minutes: r.active_minutes,
        dish_role: r.dish_role,
        cuisine: r.cuisine,
        uses_oven: r.uses_oven,
        oven_temp: r.oven_temp,
        uses_stovetop: r.uses_stovetop,
        make_ahead: r.make_ahead,
        tags: r.tags,
        created_at: r.created_at,
      })),
    );
    if (error) throw error;
    const ingredients = chunk.flatMap(({ newId, ingredients }) =>
      ingredients.map((ing, position) => ({
        ...ing,
        recipe_id: newId,
        book_id: book.id,
        position,
      })),
    );
    const steps = chunk.flatMap(({ newId, steps }) =>
      steps.map((text, position) => ({ recipe_id: newId, book_id: book.id, position, text })),
    );
    const [ing, st] = await Promise.all([
      ingredients.length ? db.from("ingredients").insert(ingredients) : { error: null },
      steps.length ? db.from("steps").insert(steps) : { error: null },
    ]);
    if (ing.error || st.error) {
      // No half-restored recipes: this chunk goes, the ones before stay.
      await db
        .from("recipes")
        .delete()
        .in(
          "id",
          chunk.map((c) => c.newId),
        );
      throw ing.error ?? st.error;
    }
    onProgress(Math.min(i + 50, total), total);
  }

  const photos = toSave.flatMap(({ newId, images }) =>
    images.map(
      (img) => () =>
        importSourceImage(
          book.id,
          newId,
          img.url,
          img.credit_name && img.credit_url ? { name: img.credit_name, url: img.credit_url } : null,
        ),
    ),
  );
  // The restoring person's own versions and marks, best effort: the recipes
  // are already in, so a failure here must not undo them.
  const versionRows = backup.versions.flatMap(({ recipe, ...v }) =>
    toSave[recipe] ? [{ ...v, recipe_id: toSave[recipe].newId, book_id: book.id }] : [],
  );
  if (versionRows.length) await db.from("recipe_versions").insert(versionRows);
  const markRows = backup.marks.flatMap(({ recipe, ...m }) =>
    toSave[recipe] ? [{ ...m, recipe_id: toSave[recipe].newId, book_id: book.id }] : [],
  );
  if (markRows.length) await db.from("recipe_marks").insert(markRows);

  let restored = 0;
  for (let i = 0; i < photos.length; i += 4) {
    const results = await Promise.all(photos.slice(i, i + 4).map((p) => p()));
    restored += results.filter(Boolean).length;
  }
  return { recipes: total, photos: restored };
}
