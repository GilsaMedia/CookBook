import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createUser, type TestUser } from "./helpers";

// Version proposals (migration 20261203120000_version_proposals.sql): a
// contributor sends a version to the owner, who accepts or declines it.

let owner: TestUser;
let contributor: TestUser;
let viewer: TestUser;
let recipe: string;

beforeAll(async () => {
  [owner, contributor, viewer] = await Promise.all([
    createUser("prop-owner"),
    createUser("prop-contrib"),
    createUser("prop-viewer"),
  ]);
  await admin()
    .from("book_members")
    .insert([
      { book_id: owner.bookId, user_id: contributor.id, role: "contributor" },
      { book_id: owner.bookId, user_id: viewer.id, role: "viewer" },
    ]);
  const { data } = await admin()
    .from("recipes")
    .insert({ book_id: owner.bookId, title: "עוגה", status: "approved", tags: [] })
    .select("id")
    .single();
  recipe = data!.id;
});

afterAll(cleanupUsers);

const keep = async (user: TestUser, name = "בלי סוכר") => {
  const { data, error } = await user.client
    .from("recipe_versions")
    .insert({
      recipe_id: recipe,
      book_id: owner.bookId,
      name,
      ingredients: [{ id: "i1", display_text: "קמח", quantity: null, unit: null }],
      steps: [{ id: "s1", text: "אופים" }],
    })
    .select("id")
    .single();
  expect(error).toBeNull();
  return data!.id;
};

const propose = (user: TestUser, id: string) =>
  user.client
    .from("recipe_versions")
    .update({ proposed_at: new Date().toISOString() })
    .eq("id", id)
    .select("proposed_at");

describe("version proposals", () => {
  it("lets a contributor propose, and the owner (only) see it", async () => {
    const id = await keep(contributor);
    expect((await owner.client.from("recipe_versions").select("id").eq("id", id)).data).toEqual([]);
    const sent = await propose(contributor, id);
    expect(sent.error).toBeNull();
    expect(sent.data![0].proposed_at).not.toBeNull();
    expect(
      (await owner.client.from("recipe_versions").select("id").eq("id", id)).data,
    ).toHaveLength(1);
    expect((await viewer.client.from("recipe_versions").select("id").eq("id", id)).data).toEqual(
      [],
    );
  });

  it("doesn't let a viewer propose", async () => {
    const id = await keep(viewer);
    expect((await propose(viewer, id)).error).not.toBeNull();
  });

  it("lets the owner accept: a credited copy of their own, and the decision on the original", async () => {
    const id = await keep(contributor, "גרסת דנה");
    await propose(contributor, id);
    const accepted = await owner.client.rpc("accept_version_proposal", { p_version: id });
    expect(accepted.error).toBeNull();
    const copy = await owner.client
      .from("recipe_versions")
      .select("user_id, name, source_credit, steps")
      .eq("id", accepted.data!)
      .single();
    expect(copy.data).toMatchObject({ user_id: owner.id });
    expect(copy.data!.name).toContain("גרסת דנה");
    expect((copy.data!.steps as unknown[]).length).toBe(1);
    const mine = await contributor.client
      .from("recipe_versions")
      .select("decision")
      .eq("id", id)
      .single();
    expect(mine.data!.decision).toBe("accepted");
    // Decided: no longer waiting for the owner.
    expect(
      (await owner.client.rpc("accept_version_proposal", { p_version: id })).error,
    ).not.toBeNull();
  });

  it("lets the owner decline with a note, and the author send it again", async () => {
    const id = await keep(contributor, "ניסיון");
    await propose(contributor, id);
    const no = await owner.client.rpc("decline_version_proposal", {
      p_version: id,
      p_note: "חסר קמח",
    });
    expect(no.error).toBeNull();
    const seen = await contributor.client
      .from("recipe_versions")
      .select("decision, decision_note")
      .eq("id", id)
      .single();
    expect(seen.data).toEqual({ decision: "declined", decision_note: "חסר קמח" });

    const again = await contributor.client
      .from("recipe_versions")
      .update({ proposed_at: new Date().toISOString() })
      .eq("id", id)
      .select("decision, decision_note")
      .single();
    expect(again.data).toEqual({ decision: null, decision_note: null });
  });

  it("keeps the decision to the owner", async () => {
    const id = await keep(contributor, "בדיקה");
    await propose(contributor, id);
    const self = await contributor.client
      .from("recipe_versions")
      .update({ decision: "accepted" })
      .eq("id", id);
    expect(self.error).not.toBeNull();
    expect(
      (await contributor.client.rpc("accept_version_proposal", { p_version: id })).error,
    ).not.toBeNull();
    expect(
      (await contributor.client.rpc("decline_version_proposal", { p_version: id })).error,
    ).not.toBeNull();
    expect(
      (await viewer.client.rpc("accept_version_proposal", { p_version: id })).error,
    ).not.toBeNull();
  });
});
