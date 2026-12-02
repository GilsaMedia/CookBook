import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createUser, type TestUser } from "./helpers";

// Source link health (migration 20261203110000_source_links.sql): the owner
// records whether a recipe's source opens; editing the link clears it.

let owner: TestUser;
let member: TestUser;
let recipe: string;

beforeAll(async () => {
  [owner, member] = await Promise.all([createUser("src-owner"), createUser("src-member")]);
  await admin()
    .from("book_members")
    .insert({ book_id: owner.bookId, user_id: member.id, role: "contributor" });
  const { data } = await admin()
    .from("recipes")
    .insert({
      book_id: owner.bookId,
      title: "מרק",
      status: "approved",
      source_url: "https://example.com/a",
      tags: [],
    })
    .select("id")
    .single();
  recipe = data!.id;
});

afterAll(cleanupUsers);

describe("source link health", () => {
  it("is recorded by the owner and cleared when the link changes", async () => {
    const now = new Date().toISOString();
    const mark = await owner.client
      .from("recipes")
      .update({ source_ok: false, source_checked_at: now })
      .eq("id", recipe)
      .select("source_ok, source_checked_at")
      .single();
    expect(mark.data).toMatchObject({ source_ok: false });
    expect(mark.data!.source_checked_at).not.toBeNull();

    const edit = await owner.client
      .from("recipes")
      .update({ source_url: "https://example.com/b" })
      .eq("id", recipe)
      .select("source_ok, source_checked_at")
      .single();
    expect(edit.data).toEqual({ source_ok: null, source_checked_at: null });
  });

  it("can't be recorded by a member who isn't the owner", async () => {
    const denied = await member.client
      .from("recipes")
      .update({ source_ok: true })
      .eq("id", recipe)
      .select();
    expect(denied.data ?? []).toEqual([]);
  });

  it("leaves it alone when something else changes", async () => {
    await owner.client
      .from("recipes")
      .update({ source_ok: true, source_checked_at: new Date().toISOString() })
      .eq("id", recipe);
    const edit = await owner.client
      .from("recipes")
      .update({ title: "מרק עוף" })
      .eq("id", recipe)
      .select("source_ok")
      .single();
    expect(edit.data!.source_ok).toBe(true);
  });
});
