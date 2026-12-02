import { supabase } from "@/lib/supabase/client";
import {
  buildShoppingList,
  DEFAULT_PANTRY,
  keyOf,
  mergeMarks,
  type Dish,
  type IngredientLine,
  type ListItem,
  type Marks,
} from "@/lib/shopping";
import { getMeal, type Meal } from "./meals";
import { parseIngredients } from "@/lib/recipes/versions";
import { allRows } from "./paged";

/**
 * The stored shopping list of a meal (migration 20261126150000_shopping):
 * rebuilt from the meal whenever it's opened or the meal changes, keeping
 * what's checked off and what's already at home.
 */

export type StoredItem = ListItem & Marks & { id: string };
export type ShoppingList = { id: string | null; doneAt: string | null; items: StoredItem[] };
export type MealList = {
  meal: Meal;
  dishes: Dish[];
  /** Every ingredient line of the meal's dishes (for "מצרכים (3/9 בבית)"). */
  lines: IngredientLine[];
  list: ShoppingList;
};

/**
 * The meal's dishes and their ingredient lines, and the book's pantry.
 * `complete`: every dish's recipe is visible to this user. A contributor's
 * recipe that isn't approved yet is hidden from the others; a list built
 * without it would drop its items.
 */
async function mealInputs(meal: Meal) {
  const db = supabase();
  const ids = [...new Set(meal.items.map((i) => i.recipeId))];
  const [recipes, ingredients, book] = await Promise.all([
    ids.length
      ? db.from("recipes").select("id, servings").in("id", ids)
      : Promise.resolve({ data: [], error: null }),
    ids.length
      ? allRows((from, to) =>
          db
            .from("ingredients")
            .select(
              "recipe_id, display_text, canonical_name, quantity, unit, section, optional, position",
            )
            .in("recipe_id", ids)
            .order("position")
            .order("id")
            .range(from, to),
        )
      : Promise.resolve([]),
    db.from("books").select("pantry").eq("id", meal.bookId).maybeSingle(),
  ]);
  if (recipes.error) throw recipes.error;
  if (book.error) throw book.error;
  const servings = new Map((recipes.data ?? []).map((r) => [r.id, r.servings]));
  const dishes: Dish[] = meal.items.map((i) => ({
    recipeId: i.recipeId,
    title: i.title,
    servings: i.servings,
    recipeServings: servings.get(i.recipeId) ?? null,
  }));
  // A dish that uses a version is shopped from the version's ingredients. A
  // version this person can't read (it should always be readable to the
  // meal's members) falls back to the recipe, never to nothing.
  const versionIds = [...new Set(meal.items.flatMap((i) => (i.versionId ? [i.versionId] : [])))];
  const versions = versionIds.length
    ? await db
        .from("recipe_versions")
        .select("id, recipe_id, ingredients")
        .in("id", versionIds)
        .then((r) => (r.error ? [] : (r.data ?? [])))
    : [];
  const versionOf = new Map(
    meal.items.flatMap((i) => {
      const v = versions.find((x) => x.id === i.versionId && x.recipe_id === i.recipeId);
      return v ? [[i.recipeId, parseIngredients(v.ingredients)] as const] : [];
    }),
  );
  const recipeLines: IngredientLine[] = ingredients
    .filter((i) => !versionOf.has(i.recipe_id))
    .map((i) => ({
      recipeId: i.recipe_id,
      displayText: i.display_text,
      canonicalName: i.canonical_name,
      quantity: i.quantity,
      unit: i.unit,
      section: i.section,
      optional: i.optional,
    }));
  const versionLines: IngredientLine[] = [...versionOf].flatMap(([recipeId, list]) =>
    list.map((i) => ({
      recipeId,
      displayText: i.display_text,
      canonicalName: i.canonical_name,
      quantity: i.quantity,
      unit: i.unit,
      section: i.section as IngredientLine["section"],
      optional: i.optional,
    })),
  );
  const lines = [...recipeLines, ...versionLines];
  return {
    dishes,
    lines,
    pantry: book.data?.pantry ?? DEFAULT_PANTRY,
    complete: ids.every((id) => servings.has(id)),
  };
}

const toStored = (row: {
  id: string;
  key: string;
  name: string;
  quantity: number | null;
  buy: number | null;
  unit: StoredItem["unit"];
  section: StoredItem["section"];
  sources: string[];
  checked: boolean;
  in_pantry: boolean;
}): StoredItem => ({
  id: row.id,
  key: row.key,
  name: row.name,
  quantity: row.quantity,
  buy: row.buy,
  unit: row.unit,
  section: row.section,
  sources: row.sources,
  pantry: false,
  checked: row.checked,
  inPantry: row.in_pantry,
});

const ITEM_COLUMNS = "id, key, name, quantity, buy, unit, section, sources, checked, in_pantry";

/** The stored list's columns are capped (migration 20261126150000_shopping). */
const NAME_MAX = 200;
const KEY_MAX = 300;

/** An ingredient line's item key, as stored. */
export const itemKey = (line: IngredientLine) => keyOf(line).slice(0, KEY_MAX);

/**
 * Builds the meal's list and brings the stored one up to date: items no
 * dish needs any more go, new ones come in (pantry staples as already at
 * home), and everything still on it keeps its marks. Only an owner or
 * contributor of the meal's book changes it, and only when they can see
 * every dish; anyone else gets it as stored and freshly built.
 *
 * Checks and "at home" marks are never written here for items already
 * stored: another phone may have just changed them.
 */
export async function syncList(mealId: string): Promise<MealList | null> {
  const db = supabase();
  const meal = await getMeal(mealId);
  if (!meal) return null;
  const { dishes, lines, pantry, complete } = await mealInputs(meal);
  const built = buildShoppingList(dishes, lines, pantry).map((i) => ({
    ...i,
    key: i.key.slice(0, KEY_MAX),
    name: i.name.slice(0, NAME_MAX),
  }));
  const canWrite = meal.canPlan && complete;

  const readList = () =>
    db.from("shopping_lists").select("id, done_at").eq("meal_id", meal.id).maybeSingle();
  let { data: list, error: listError } = await readList();
  if (listError) throw listError;
  if (!list && canWrite) {
    const { error } = await db
      .from("shopping_lists")
      .upsert(
        { meal_id: meal.id, book_id: meal.bookId },
        { onConflict: "meal_id", ignoreDuplicates: true },
      );
    if (error) throw error;
    ({ data: list, error: listError } = await readList());
    if (listError) throw listError;
  }

  // A failed read must not look like an empty list: rebuilding from it
  // would reset every mark.
  const readItems = async (listId: string) => {
    const { data, error } = await db
      .from("shopping_items")
      .select(ITEM_COLUMNS)
      .eq("list_id", listId);
    if (error) throw error;
    return data.map(toStored);
  };
  const stored = list ? await readItems(list.id) : [];
  const { items, removed } = mergeMarks(stored, built);
  let ids = new Map(stored.map((s) => [s.key, s.id]));
  let doneAt = list?.done_at ?? null;

  if (list && canWrite) {
    const byKey = new Map(stored.map((s) => [s.key, s]));
    const added = items.filter((i) => !byKey.has(i.key));
    const changed = items.filter((i) => {
      const s = byKey.get(i.key);
      return (
        s &&
        (s.name !== i.name ||
          s.quantity !== i.quantity ||
          s.buy !== i.buy ||
          s.unit !== i.unit ||
          s.section !== i.section ||
          s.sources.join("|") !== i.sources.join("|"))
      );
    });
    const listId = list.id;
    const row = (i: ListItem) => ({
      list_id: listId,
      book_id: meal.bookId,
      key: i.key,
      name: i.name,
      quantity: i.quantity,
      buy: i.buy,
      unit: i.unit,
      section: i.section,
      sources: i.sources,
    });
    const results = await Promise.all([
      removed.length
        ? db
            .from("shopping_items")
            .delete()
            .in(
              "id",
              removed.map((r) => r.id),
            )
        : { error: null },
      // New items with their starting marks; if another phone just added
      // the same one, its row (and marks) win.
      added.length
        ? db.from("shopping_items").upsert(
            added.map((i) => ({ ...row(i), checked: i.checked, in_pantry: i.inPantry })),
            { onConflict: "list_id,key", ignoreDuplicates: true },
          )
        : { error: null },
      // Existing items: amounts and sources only, never their marks.
      changed.length
        ? db.from("shopping_items").upsert(changed.map(row), { onConflict: "list_id,key" })
        : { error: null },
      // Something new to buy: the list isn't finished any more.
      added.some((i) => !i.inPantry) && doneAt
        ? db.from("shopping_lists").update({ done_at: null }).eq("id", listId)
        : { error: null },
    ]);
    for (const r of results) if (r.error) throw r.error;
    if (added.some((i) => !i.inPantry)) doneAt = null;
    if (removed.length || added.length || changed.length) {
      const fresh = await readItems(listId);
      ids = new Map(fresh.map((f) => [f.key, f.id]));
      // Marks another phone set in the meantime are the ones that count.
      const marks = new Map(fresh.map((f) => [f.key, f]));
      return {
        meal,
        dishes,
        lines,
        list: {
          id: listId,
          doneAt,
          items: items
            .filter((i) => ids.has(i.key))
            .map((i) => {
              const f = marks.get(i.key)!;
              return { ...i, id: f.id, checked: f.checked, inPantry: f.inPantry };
            }),
        },
      };
    }
  }
  return {
    meal,
    dishes,
    lines,
    list: {
      id: list?.id ?? null,
      doneAt,
      // An item not stored (see `isSaved`) goes by its key.
      items: items.map((i) => ({ ...i, id: ids.get(i.key) ?? i.key })),
    },
  };
}

/** Whether an item is stored, so it can be checked off or marked as at home. */
export const isSaved = (item: StoredItem) => item.id !== item.key;

export async function setChecked(itemId: string, checked: boolean) {
  const { error } = await supabase().from("shopping_items").update({ checked }).eq("id", itemId);
  if (error) throw error;
}

/** "יש בבית": off the list (into "כבר יש בבית"), or back onto it. */
export async function setInPantry(itemId: string, inPantry: boolean) {
  const { error } = await supabase()
    .from("shopping_items")
    .update({ in_pantry: inPantry })
    .eq("id", itemId);
  if (error) throw error;
}

/** "סיימתי". */
export async function finishList(listId: string) {
  const { error } = await supabase()
    .from("shopping_lists")
    .update({ done_at: new Date().toISOString() })
    .eq("id", listId);
  if (error) throw error;
}
