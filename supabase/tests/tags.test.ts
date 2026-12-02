import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createUser, type TestUser } from "./helpers";

// Recipe tags (migration 20261202130000_recipe_tags.sql): the owner edits
// them; a few short words only.

let owner: TestUser;
let contributor: TestUser;
let recipe: string;

beforeAll(async () => {
  [owner, contributor] = await Promise.all([createUser("tag-owner"), createUser("tag-contrib")]);
  await admin()
    .from("book_members")
    .insert({ book_id: owner.bookId, user_id: contributor.id, role: "contributor" });
  const { data } = await admin()
    .from("recipes")
    .insert({ book_id: owner.bookId, title: "פשטידה", status: "approved", tags: ["ישן"] })
    .select("id")
    .single();
  recipe = data!.id;
});

afterAll(cleanupUsers);

describe("recipe tags", () => {
  it("the owner sets them; a contributor can't change an approved recipe's", async () => {
    const set = await owner.client
      .from("recipes")
      .update({ tags: ["לשבת", "מהיר"] })
      .eq("id", recipe)
      .select("tags")
      .single();
    expect(set.data!.tags).toEqual(["לשבת", "מהיר"]);

    const denied = await contributor.client
      .from("recipes")
      .update({ tags: ["גנוב"] })
      .eq("id", recipe)
      .select();
    expect(denied.data ?? []).toEqual([]);
  });

  it("refuses empty, long or too many tags", async () => {
    const bad = (tags: string[]) => owner.client.from("recipes").update({ tags }).eq("id", recipe);
    expect((await bad([""])).error).not.toBeNull();
    expect((await bad(["x".repeat(41)])).error).not.toBeNull();
    expect((await bad(Array.from({ length: 21 }, (_, i) => `t${i}`))).error).not.toBeNull();
    expect((await bad(["x".repeat(40)])).error).toBeNull();
  });
});
