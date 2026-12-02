import { supabase } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/database.types";
import { myId } from "./me";
import { allRows } from "./paged";

/**
 * Meals (migration 20261126090000_meals.sql). The book's draft meal is its
 * tray; saving gives it a title and a date.
 */

export type MealStatus = Database["public"]["Enums"]["meal_status"];
type DishRole = Database["public"]["Enums"]["dish_role"];

export type MealSummary = {
  id: string;
  title: string;
  date: string | null;
  status: MealStatus;
  dishes: number;
  /** Who opened it, and when (ISO). */
  createdBy: string | null;
  createdAt: string;
};

export type MealItem = {
  id: string;
  mealId: string;
  bookId: string;
  recipeId: string;
  title: string;
  servings: number | null;
  position: number;
  addedBy: string | null;
  /** The planner's own version of the recipe this dish uses; null: the recipe itself. */
  versionId: string | null;
  dishRole: DishRole | null;
  category: string | null;
};

export type Meal = MealSummary & {
  bookId: string;
  items: MealItem[];
  /**
   * Whether this user may change this meal: an owner or contributor of the
   * meal's own book, which needn't be the book chosen on this device.
   */
  canPlan: boolean;
};

/** Thrown when the database says no (not_found, or a policy). */
export class MealError extends Error {}

/** "הוספה לארוחה": onto the recipe's book's tray. Resolves with the tray's id. */
export async function addToTray(recipeId: string): Promise<string> {
  const { data, error } = await supabase().rpc("add_to_tray", { p_recipe: recipeId });
  if (error) throw new MealError(error.message);
  return data;
}

/**
 * "פתיחת ארוחה": a new active meal with a name and a date; the one that was
 * active joins the list. Resolves with its id.
 */
export async function openMeal(bookId: string, title: string, date: string): Promise<string> {
  const { data, error } = await supabase().rpc("open_meal", {
    p_book: bookId,
    p_title: title,
    p_date: date,
  });
  if (error) throw new MealError(error.message);
  return data;
}

export type Tray = {
  id: string;
  count: number;
  title: string;
  date: string | null;
  /** The recipes already in it: a dish goes into a meal once. */
  recipeIds: string[];
};

/** The book's active meal (its tray), if it has one. */
export async function getTray(bookId: string): Promise<Tray | null> {
  const { data, error } = await supabase()
    .from("meals")
    .select("id, title, date, meal_items(recipe_id)")
    .eq("book_id", bookId)
    .eq("status", "draft")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const recipeIds = (data.meal_items ?? []).map((i) => i.recipe_id);
  return { id: data.id, count: recipeIds.length, title: data.title, date: data.date, recipeIds };
}

/** The tray first, then saved meals, latest date first. */
export async function listMeals(bookId: string): Promise<MealSummary[]> {
  const { data, error } = await supabase()
    .from("meals")
    .select("id, title, date, status, created_by, created_at, meal_items(count)")
    .eq("book_id", bookId)
    .order("date", { ascending: false, nullsFirst: true })
    .limit(100);
  if (error) throw error;
  return data
    .map((m) => ({
      id: m.id,
      title: m.title,
      date: m.date,
      status: m.status,
      dishes: (m.meal_items as unknown as { count: number }[])[0]?.count ?? 0,
      createdBy: m.created_by,
      createdAt: m.created_at,
    }))
    .sort((a, b) => Number(b.status === "draft") - Number(a.status === "draft"));
}

export async function getMeal(id: string): Promise<Meal | null> {
  const db = supabase();
  const { data, error } = await db
    .from("meals")
    .select(
      "id, book_id, title, date, status, created_by, created_at, meal_items(id, meal_id, book_id, recipe_id, version_id, servings, position, added_by, recipes(title, dish_role, categories(name)))",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const items = (data.meal_items ?? [])
    .map((i) => ({
      id: i.id,
      mealId: i.meal_id,
      bookId: i.book_id,
      recipeId: i.recipe_id,
      title: i.recipes?.title ?? "",
      servings: i.servings,
      position: i.position,
      addedBy: i.added_by,
      versionId: i.version_id,
      dishRole: i.recipes?.dish_role ?? null,
      category: i.recipes?.categories?.name ?? null,
    }))
    .sort((a, b) => a.position - b.position);
  const { data: me } = await db
    .from("book_members")
    .select("role")
    .eq("book_id", data.book_id)
    .eq("user_id", (await myId()) ?? "")
    .is("revoked_at", null)
    .maybeSingle();
  return {
    id: data.id,
    bookId: data.book_id,
    canPlan: me?.role === "owner" || me?.role === "contributor",
    title: data.title,
    date: data.date,
    status: data.status,
    dishes: items.length,
    createdBy: data.created_by,
    createdAt: data.created_at,
    items,
  };
}

/** Names of the book's members, by user id (for "נפתחה על ידי", "👤"). */
export async function bookPeople(bookId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase().rpc("book_people", { p_book: bookId });
  if (error) return new Map();
  return new Map(data.map((p) => [p.user_id, p.name]));
}

/** Each dish's ingredients, for its "מצרכים" list. */
export async function mealIngredients(recipeIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (recipeIds.length === 0) return out;
  const data = await allRows((from, to) =>
    supabase()
      .from("ingredients")
      .select("recipe_id, display_text, position")
      .in("recipe_id", recipeIds)
      .order("position")
      .order("id")
      .range(from, to),
  );
  for (const i of data) out.set(i.recipe_id, [...(out.get(i.recipe_id) ?? []), i.display_text]);
  return out;
}

/** Saves the tray (or edits a meal): title, date and, for the tray, status 'done'. */
export async function updateMeal(
  id: string,
  change: { title?: string; date?: string | null; status?: MealStatus },
) {
  const { error } = await supabase().from("meals").update(change).eq("id", id);
  if (error) throw new MealError(error.message);
}

export async function deleteMeal(id: string) {
  const { error } = await supabase().from("meals").delete().eq("id", id);
  if (error) throw new MealError(error.message);
}

/** A recipe's own servings: what a dish starts with. */
export async function recipeServings(recipeId: string): Promise<number | null> {
  const { data } = await supabase()
    .from("recipes")
    .select("servings")
    .eq("id", recipeId)
    .maybeSingle();
  return data?.servings ?? null;
}

/** Adds a dish at the end of a meal; a dish already in it isn't added twice. */
export async function addItem(meal: Meal, recipeId: string, servings: number | null) {
  if (meal.items.some((i) => i.recipeId === recipeId)) return;
  const position = Math.max(-1, ...meal.items.map((i) => i.position)) + 1;
  const { error } = await supabase()
    .from("meal_items")
    .insert({ meal_id: meal.id, book_id: meal.bookId, recipe_id: recipeId, servings, position });
  if (error) throw new MealError(error.message);
}

/** "החלפה": another recipe in the same place. */
export async function swapItem(itemId: string, recipeId: string, servings: number | null) {
  const { error } = await supabase()
    .from("meal_items")
    .update({ recipe_id: recipeId, servings })
    .eq("id", itemId);
  if (error) throw new MealError(error.message);
}

export async function setServings(itemId: string, servings: number) {
  const { error } = await supabase().from("meal_items").update({ servings }).eq("id", itemId);
  if (error) throw new MealError(error.message);
}

/** "הסרה". Keep the item to put it back with `restoreItem` ("בטל"). */
export async function removeItem(itemId: string) {
  const { error } = await supabase().from("meal_items").delete().eq("id", itemId);
  if (error) throw new MealError(error.message);
}

export async function restoreItem(item: MealItem) {
  const row = {
    id: item.id,
    added_by: item.addedBy,
    meal_id: item.mealId,
    book_id: item.bookId,
    recipe_id: item.recipeId,
    servings: item.servings,
    position: item.position,
  };
  const db = supabase();
  // With its version; if it was someone else's version, the dish comes back with the recipe.
  const first = item.versionId
    ? await db.from("meal_items").insert({ ...row, version_id: item.versionId })
    : { error: true as const };
  if (!first.error) return;
  const { error } = await db.from("meal_items").insert(row);
  if (error) throw new MealError(error.message);
}

/** The dish uses one of your versions of its recipe (null: the recipe itself). */
export async function setVersion(itemId: string, versionId: string | null) {
  const { error } = await supabase()
    .from("meal_items")
    .update({ version_id: versionId })
    .eq("id", itemId);
  if (error) throw new MealError(error.message);
}

/**
 * A meal planned for a day ahead: a saved meal, not the tray, so planning
 * never replaces the meal being put together. Resolves with its id.
 */
export async function createPlannedMeal(bookId: string, date: string): Promise<string> {
  const { data, error } = await supabase()
    .from("meals")
    .insert({ book_id: bookId, title: "", date, status: "done" })
    .select("id")
    .single();
  if (error) throw new MealError(error.message);
  return data.id;
}
