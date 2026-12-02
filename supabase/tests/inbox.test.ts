import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createUser, type TestUser } from "./helpers";

// The approval inbox (migration 20261202120000_recipe_review.sql): a
// contributor's recipe waits as pending; only the owner decides; a rejected
// one stays visible to its author for 30 days, then goes.

let owner: TestUser;
let author: TestUser;
let other: TestUser;
let existing: string;

beforeAll(async () => {
  [owner, author, other] = await Promise.all([
    createUser("inbox-owner"),
    createUser("inbox-author"),
    createUser("inbox-other"),
  ]);
  await admin()
    .from("book_members")
    .insert([
      { book_id: owner.bookId, user_id: author.id, role: "contributor" },
      { book_id: owner.bookId, user_id: other.id, role: "contributor" },
    ]);
  const { data } = await admin()
    .from("recipes")
    .insert({ book_id: owner.bookId, title: "חומוס", status: "approved", tags: [] })
    .select("id")
    .single();
  existing = data!.id;
});

afterAll(cleanupUsers);

async function submit(user: TestUser, title: string) {
  const { data, error } = await user.client
    .from("recipes")
    .insert({ book_id: owner.bookId, title, status: "pending", tags: [] })
    .select("id")
    .single();
  expect(error).toBeNull();
  return data!.id;
}

describe("approval inbox", () => {
  it("shows the owner every pending recipe and an author only their own", async () => {
    const a = await submit(author, "פשטידת תרד");
    const b = await submit(other, "קוגל");
    const ownerSees = await owner.client.from("recipes").select("id").eq("status", "pending");
    expect(ownerSees.data!.map((r) => r.id).sort()).toEqual([a, b].sort());
    const authorSees = await author.client.from("recipes").select("id").eq("status", "pending");
    expect(authorSees.data!.map((r) => r.id)).toEqual([a]);
  });

  it("lets only the owner approve or reject, and rejection carries a note", async () => {
    const id = await submit(author, "עוגת גבינה");
    const self = await author.client
      .from("recipes")
      .update({ status: "approved" })
      .eq("id", id)
      .select();
    expect(self.error ?? self.data!.length === 0).toBeTruthy();
    const note = await author.client
      .from("recipes")
      .update({ review_note: "אני מאשר" })
      .eq("id", id);
    expect(note.error).not.toBeNull();

    const rejected = await owner.client
      .from("recipes")
      .update({ status: "rejected", review_note: "חסרה כמות קמח" })
      .eq("id", id)
      .select("status, review_note, reviewed_at")
      .single();
    expect(rejected.error).toBeNull();
    expect(rejected.data!.reviewed_at).not.toBeNull();
    const seen = await author.client.from("recipes").select("review_note").eq("id", id).single();
    expect(seen.data!.review_note).toBe("חסרה כמות קמח");

    // Fixing and resubmitting clears the decision.
    const again = await author.client
      .from("recipes")
      .update({ status: "pending" })
      .eq("id", id)
      .select("status, review_note, reviewed_at")
      .single();
    expect(again.data).toEqual({ status: "pending", review_note: null, reviewed_at: null });
  });

  it("hides a rejected recipe from its author after 30 days, and purge_rejected deletes it", async () => {
    const id = await submit(author, "ישן");
    await owner.client
      .from("recipes")
      .update({ status: "rejected", review_note: "לא" })
      .eq("id", id);
    const visible = await author.client.from("recipes").select("id").eq("id", id);
    expect(visible.data).toHaveLength(1);

    await admin()
      .from("recipes")
      .update({ reviewed_at: new Date(Date.now() - 31 * 864e5).toISOString() })
      .eq("id", id);
    expect((await author.client.from("recipes").select("id").eq("id", id)).data).toEqual([]);
    expect((await owner.client.from("recipes").select("id").eq("id", id)).data).toHaveLength(1);

    const purged = await owner.client.rpc("purge_rejected", { p_book: owner.bookId });
    expect(purged.data).toBeGreaterThanOrEqual(1);
    expect((await admin().from("recipes").select("id").eq("id", id)).data).toEqual([]);
  });

  it("approve_as_version turns a pending recipe into the owner's credited version", async () => {
    const id = await submit(author, "חומוס עם טחינה");
    await owner.client.from("ingredients").insert({
      recipe_id: id,
      book_id: owner.bookId,
      display_text: "חומוס מבושל",
      position: 0,
    });
    // Ingredients of a pending recipe are the author's to add.
    await author.client.from("ingredients").insert({
      recipe_id: id,
      book_id: owner.bookId,
      display_text: "טחינה",
      position: 1,
    });

    const denied = await author.client.rpc("approve_as_version", {
      p_recipe: id,
      p_target: existing,
    });
    expect(denied.error).not.toBeNull();

    const made = await owner.client.rpc("approve_as_version", { p_recipe: id, p_target: existing });
    expect(made.error).toBeNull();
    const version = await owner.client
      .from("recipe_versions")
      .select("recipe_id, user_id, ingredients, source_credit")
      .eq("id", made.data!)
      .single();
    expect(version.data).toMatchObject({ recipe_id: existing, user_id: owner.id });
    expect((version.data!.ingredients as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect((await admin().from("recipes").select("id").eq("id", id)).data).toEqual([]);

    // Not onto an unapproved recipe, nor itself.
    const p = await submit(author, "שוב");
    const bad = await owner.client.rpc("approve_as_version", { p_recipe: p, p_target: p });
    expect(bad.error).not.toBeNull();
  });
});
