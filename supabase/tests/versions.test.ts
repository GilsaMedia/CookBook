import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createUser, type TestUser } from "./helpers";

// Recipe versions (migration 20261202100000_recipe_versions.sql): personal
// copies, seen and changed only by their author, kept by any member of the
// book, one default per person per recipe, gone with the recipe.

let owner: TestUser;
let viewer: TestUser;
let stranger: TestUser;
let recipe: string;

beforeAll(async () => {
  [owner, viewer, stranger] = await Promise.all([
    createUser("ver-owner"),
    createUser("ver-viewer"),
    createUser("ver-stranger"),
  ]);
  await admin()
    .from("book_members")
    .insert({ book_id: owner.bookId, user_id: viewer.id, role: "viewer" });
  const { data: r } = await admin()
    .from("recipes")
    .insert({ book_id: owner.bookId, title: "עוגת שוקולד", status: "approved", tags: [] })
    .select("id")
    .single();
  recipe = r!.id;
});

afterAll(cleanupUsers);

const keep = (user: TestUser, extra: Record<string, unknown> = {}) =>
  user.client
    .from("recipe_versions")
    .insert({ recipe_id: recipe, book_id: owner.bookId, ...extra })
    .select()
    .single();

describe("recipe versions", () => {
  it("any member keeps their own; nobody else sees it", async () => {
    const mine = await keep(owner, { ingredients: [{ id: "a", display_text: "קמח" }] });
    expect(mine.error).toBeNull();
    expect(mine.data).toMatchObject({ user_id: owner.id, name: "הגרסה שלי", is_default: false });

    const theirs = await keep(viewer);
    expect(theirs.error).toBeNull();

    const seenByOwner = await owner.client.from("recipe_versions").select("id");
    expect(seenByOwner.data!.map((v) => v.id)).toEqual([mine.data!.id]);

    const seenByStranger = await stranger.client.from("recipe_versions").select("id");
    expect(seenByStranger.data).toEqual([]);

    // A viewer can't change or delete the owner's version.
    const change = await viewer.client
      .from("recipe_versions")
      .update({ name: "גנוב" })
      .eq("id", mine.data!.id)
      .select();
    expect(change.data).toEqual([]);
    await viewer.client.from("recipe_versions").delete().eq("id", mine.data!.id);
    const still = await admin().from("recipe_versions").select("id").eq("id", mine.data!.id);
    expect(still.data).toHaveLength(1);
  });

  it("can't be kept in a book the person isn't in, nor as someone else", async () => {
    const outsider = await keep(stranger);
    expect(outsider.error).not.toBeNull();
    const asOther = await owner.client
      .from("recipe_versions")
      .insert({ recipe_id: recipe, book_id: owner.bookId, user_id: viewer.id });
    expect(asOther.error).not.toBeNull();
  });

  it("rejects a malformed or oversized copy", async () => {
    expect((await keep(owner, { ingredients: { not: "a list" } })).error).not.toBeNull();
    const big = Array.from({ length: 201 }, (_, i) => ({ id: String(i), display_text: "x" }));
    expect((await keep(owner, { ingredients: big })).error).not.toBeNull();
  });

  it("has one default per person per recipe, switched by version_set_default", async () => {
    const a = (await keep(owner, { name: "א" })).data!;
    const b = (await keep(owner, { name: "ב" })).data!;
    expect((await owner.client.rpc("version_set_default", { p_version: a.id })).error).toBeNull();
    expect((await owner.client.rpc("version_set_default", { p_version: b.id })).error).toBeNull();
    const rows = await owner.client
      .from("recipe_versions")
      .select("id, is_default")
      .in("id", [a.id, b.id]);
    expect(rows.data!.find((v) => v.id === a.id)!.is_default).toBe(false);
    expect(rows.data!.find((v) => v.id === b.id)!.is_default).toBe(true);

    // Someone else's default is untouched, and they can't set yours.
    const v = (await keep(viewer, { name: "ג" })).data!;
    await viewer.client.rpc("version_set_default", { p_version: v.id });
    const notMine = await viewer.client.rpc("version_set_default", { p_version: a.id });
    expect(notMine.error).not.toBeNull();
    const after = await admin()
      .from("recipe_versions")
      .select("id, is_default")
      .in("id", [a.id, b.id, v.id]);
    const byId = new Map(after.data!.map((x) => [x.id, x.is_default]));
    expect(byId.get(b.id)).toBe(true);
    expect(byId.get(a.id)).toBe(false);
    expect(byId.get(v.id)).toBe(true);
  });

  it("go with the recipe; a meal dish falls back to the recipe", async () => {
    const { data: r } = await admin()
      .from("recipes")
      .insert({ book_id: owner.bookId, title: "זמני", status: "approved", tags: [] })
      .select("id")
      .single();
    const ver = (
      await owner.client
        .from("recipe_versions")
        .insert({ recipe_id: r!.id, book_id: owner.bookId })
        .select()
        .single()
    ).data!;
    await admin().from("recipes").delete().eq("id", r!.id);
    const gone = await admin().from("recipe_versions").select("id").eq("id", ver.id);
    expect(gone.data).toEqual([]);

    const { data: meal } = await admin()
      .from("meals")
      .insert({ book_id: owner.bookId, title: "ארוחה" })
      .select("id")
      .single();
    const mine = (await keep(owner, { name: "לארוחה" })).data!;
    const { data: item } = await admin()
      .from("meal_items")
      .insert({ meal_id: meal!.id, book_id: owner.bookId, recipe_id: recipe, version_id: mine.id })
      .select("id")
      .single();
    await owner.client.from("recipe_versions").delete().eq("id", mine.id);
    const after = await admin().from("meal_items").select("version_id").eq("id", item!.id).single();
    expect(after.data!.version_id).toBeNull();
  });
});
