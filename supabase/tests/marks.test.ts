import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createUser, type TestUser } from "./helpers";

// Recipe marks (migration 20261202110000_recipe_marks.sql): favorite,
// worked / didn't, a note and a cooked count, private to each person.

let owner: TestUser;
let viewer: TestUser;
let stranger: TestUser;
let recipe: string;

beforeAll(async () => {
  [owner, viewer, stranger] = await Promise.all([
    createUser("mark-owner"),
    createUser("mark-viewer"),
    createUser("mark-stranger"),
  ]);
  await admin()
    .from("book_members")
    .insert({ book_id: owner.bookId, user_id: viewer.id, role: "viewer" });
  const { data: r } = await admin()
    .from("recipes")
    .insert({ book_id: owner.bookId, title: "פשטידה", status: "approved", tags: [] })
    .select("id")
    .single();
  recipe = r!.id;
});

afterAll(cleanupUsers);

describe("recipe marks", () => {
  it("are one row per person per recipe, private to them", async () => {
    const mine = await owner.client
      .from("recipe_marks")
      .insert({ recipe_id: recipe, book_id: owner.bookId, favorite: true, outcome: "worked" })
      .select()
      .single();
    expect(mine.error).toBeNull();
    expect(mine.data).toMatchObject({ user_id: owner.id, favorite: true, cooked_count: 0 });

    const twice = await owner.client
      .from("recipe_marks")
      .insert({ recipe_id: recipe, book_id: owner.bookId });
    expect(twice.error).not.toBeNull();

    // A viewer keeps their own, and sees only theirs.
    const theirs = await viewer.client
      .from("recipe_marks")
      .insert({ recipe_id: recipe, book_id: owner.bookId, note: "טעים" });
    expect(theirs.error).toBeNull();
    const seen = await viewer.client.from("recipe_marks").select("user_id");
    expect(seen.data).toEqual([{ user_id: viewer.id }]);

    // A stranger can't keep one in this book, nor read any.
    const outsider = await stranger.client
      .from("recipe_marks")
      .insert({ recipe_id: recipe, book_id: owner.bookId });
    expect(outsider.error).not.toBeNull();
    expect((await stranger.client.from("recipe_marks").select("user_id")).data).toEqual([]);

    // Nobody changes someone else's row.
    const edit = await viewer.client
      .from("recipe_marks")
      .update({ favorite: true })
      .eq("user_id", owner.id)
      .select();
    expect(edit.data).toEqual([]);
  });

  it("limits the note", async () => {
    const long = await owner.client
      .from("recipe_marks")
      .update({ note: "x".repeat(2001) })
      .eq("recipe_id", recipe);
    expect(long.error).not.toBeNull();
  });

  it("mark_cooked counts each time, for the caller only, creating the row if needed", async () => {
    const first = await owner.client.rpc("mark_cooked", { p_recipe: recipe });
    expect(first.error).toBeNull();
    const second = await owner.client.rpc("mark_cooked", { p_recipe: recipe });
    expect(second.data).toMatchObject({ cooked_count: 2, favorite: true });
    expect(second.data!.last_cooked_at).not.toBeNull();

    const other = await admin()
      .from("recipe_marks")
      .select("cooked_count")
      .eq("user_id", viewer.id)
      .single();
    expect(other.data!.cooked_count).toBe(0);

    // Someone outside the book can't count a cook there.
    const outsider = await stranger.client.rpc("mark_cooked", { p_recipe: recipe });
    expect(outsider.error).not.toBeNull();
  });
});
