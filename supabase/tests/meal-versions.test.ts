import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createUser, type TestUser } from "./helpers";

// Versions in meals (migration 20261202140000_meal_versions.sql): the
// author picks their own version for a dish; everyone who sees the meal can
// read that version; nobody else can pick it.

let owner: TestUser;
let planner: TestUser;
let stranger: TestUser;
let cake: string;
let soup: string;

beforeAll(async () => {
  [owner, planner, stranger] = await Promise.all([
    createUser("mv-owner"),
    createUser("mv-planner"),
    createUser("mv-stranger"),
  ]);
  await admin()
    .from("book_members")
    .insert({ book_id: owner.bookId, user_id: planner.id, role: "contributor" });
  const { data: rs } = await admin()
    .from("recipes")
    .insert([
      { book_id: owner.bookId, title: "עוגה", status: "approved", tags: [] },
      { book_id: owner.bookId, title: "מרק", status: "approved", tags: [] },
    ])
    .select("id, title");
  cake = rs!.find((r) => r.title === "עוגה")!.id;
  soup = rs!.find((r) => r.title === "מרק")!.id;
});

afterAll(cleanupUsers);

/** A meal of its own with one dish (a dish goes into a meal once). */
async function dish(recipeId: string, extra: Record<string, unknown> = {}) {
  const { data: m } = await admin()
    .from("meals")
    // A book has one draft meal (its tray), so these are saved meals.
    .insert({ book_id: owner.bookId, title: "ארוחה", status: "done" })
    .select("id")
    .single();
  const { data: i, error } = await admin()
    .from("meal_items")
    .insert({ meal_id: m!.id, book_id: owner.bookId, recipe_id: recipeId, ...extra })
    .select("id")
    .single();
  expect(error).toBeNull();
  return i!.id;
}

const version = async (user: TestUser, recipeId: string, name = "גרסה") => {
  const { data, error } = await user.client
    .from("recipe_versions")
    .insert({ recipe_id: recipeId, book_id: owner.bookId, name })
    .select("id")
    .single();
  expect(error).toBeNull();
  return data!.id;
};

const versionOf = async (item: string) =>
  (await admin().from("meal_items").select("version_id").eq("id", item).single()).data!.version_id;

describe("a version in a meal", () => {
  it("is picked by its author, then readable by the book's members only", async () => {
    const v = await version(owner, cake, "בלי סוכר");
    const item = await dish(cake);
    // Before a meal uses it, nobody else sees it.
    expect((await planner.client.from("recipe_versions").select("id").eq("id", v)).data).toEqual(
      [],
    );

    const pick = await owner.client.from("meal_items").update({ version_id: v }).eq("id", item);
    expect(pick.error).toBeNull();
    expect(await versionOf(item)).toBe(v);

    expect(
      (await planner.client.from("recipe_versions").select("id").eq("id", v)).data,
    ).toHaveLength(1);
    expect((await stranger.client.from("recipe_versions").select("id").eq("id", v)).data).toEqual(
      [],
    );
  });

  it("can't be someone else's version", async () => {
    const v = await version(owner, cake);
    const item = await dish(cake);
    const theirs = await planner.client.from("meal_items").update({ version_id: v }).eq("id", item);
    expect(theirs.error).not.toBeNull();
    expect(await versionOf(item)).toBeNull();
  });

  it("can't be another recipe's version", async () => {
    const v = await version(owner, cake);
    const item = await dish(soup);
    const wrong = await owner.client.from("meal_items").update({ version_id: v }).eq("id", item);
    expect(wrong.error).not.toBeNull();
  });

  it("goes back to the recipe when the dish is swapped for another", async () => {
    const v = await version(owner, cake);
    const item = await dish(cake, { version_id: v });
    const swap = await owner.client.from("meal_items").update({ recipe_id: soup }).eq("id", item);
    expect(swap.error).toBeNull();
    expect(await versionOf(item)).toBeNull();
  });

  it("falls away when the version is deleted", async () => {
    const v = await version(owner, cake);
    const item = await dish(cake, { version_id: v });
    await owner.client.from("recipe_versions").delete().eq("id", v);
    expect(await versionOf(item)).toBeNull();
  });
});
