import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createUser, type TestUser } from "./helpers";

// Migration 20261129100000_access_and_sharing_fixes.sql: memberships only by
// invitation, profiles only for approved companions, no rejoining with an old
// invitation, no copies of copies between books that follow each other, and
// shares only to the address the admin approved.

let owner: TestUser;
let member: TestUser;
let stranger: TestUser;

beforeAll(async () => {
  [owner, member, stranger] = await Promise.all([
    createUser("fix-owner"),
    createUser("fix-member"),
    createUser("fix-stranger"),
  ]);
  await admin()
    .from("book_members")
    .insert({ book_id: owner.bookId, user_id: member.id, role: "contributor" });
});

afterAll(cleanupUsers);

const share = (from: TestUser, to: TestUser, canAdd = false) =>
  from.client
    .from("shares")
    .insert({
      from_book_id: from.bookId,
      from_user: from.id,
      sender_name: "גיל",
      to_email: to.email.toLowerCase(),
      recipe_ids: null,
      can_add: canAdd,
    })
    .select("id")
    .single();

describe("memberships", () => {
  it("can't be made by an owner directly, so no one's email can be read that way", async () => {
    const { error } = await owner.client
      .from("book_members")
      .insert({ book_id: owner.bookId, user_id: stranger.id, role: "viewer" });
    expect(error).not.toBeNull();
    expect(
      (await owner.client.from("profiles").select("email").eq("id", stranger.id)).data,
    ).toEqual([]);
  });

  it("can't be moved to another person", async () => {
    await owner.client
      .from("book_members")
      .update({ user_id: stranger.id })
      .eq("book_id", owner.bookId)
      .eq("user_id", member.id);
    const { data } = await admin()
      .from("book_members")
      .select("user_id")
      .eq("book_id", owner.bookId)
      .eq("role", "contributor");
    expect(data).toEqual([{ user_id: member.id }]);
  });
});

describe("profiles", () => {
  it("of book companions are hidden from an account that was turned down", async () => {
    expect(
      (await member.client.from("profiles").select("email").eq("id", owner.id)).data,
    ).toHaveLength(1);
    await admin().from("profiles").update({ approved_at: null }).eq("id", member.id);
    expect((await member.client.from("profiles").select("email").eq("id", owner.id)).data).toEqual(
      [],
    );
    await admin()
      .from("profiles")
      .update({ approved_at: new Date().toISOString() })
      .eq("id", member.id);
  });
});

describe("an invitation into the book", () => {
  it("sent before someone was taken out doesn't let them back in; a new one does", async () => {
    const rejoiner = await createUser("fix-rejoiner");
    const { data: first } = await share(owner, rejoiner, true);
    const { data: spare } = await share(owner, rejoiner, true);
    expect((await rejoiner.client.rpc("accept_share", { p_share: first!.id })).error).toBeNull();
    await owner.client
      .from("book_members")
      .update({ revoked_at: new Date().toISOString() })
      .eq("book_id", owner.bookId)
      .eq("user_id", rejoiner.id);

    const again = await rejoiner.client.rpc("accept_share", { p_share: spare!.id });
    expect(again.error?.message).toContain("not_found");
    const { data: row } = await admin()
      .from("book_members")
      .select("revoked_at")
      .eq("book_id", owner.bookId)
      .eq("user_id", rejoiner.id)
      .single();
    expect(row!.revoked_at).not.toBeNull();

    const { data: fresh } = await share(owner, rejoiner, true);
    expect((await rejoiner.client.rpc("accept_share", { p_share: fresh!.id })).error).toBeNull();
  });
});

describe("two books that follow each other", () => {
  it("pass on their own recipes, not the copies they got from each other", async () => {
    const [a, b] = await Promise.all([createUser("fix-a"), createUser("fix-b")]);
    await admin()
      .from("recipes")
      .insert([
        { book_id: a.bookId, title: "של א", status: "approved", tags: [] },
        { book_id: b.bookId, title: "של ב", status: "approved", tags: [] },
      ]);
    const { data: ab } = await share(a, b);
    expect((await b.client.rpc("accept_share", { p_share: ab!.id })).data).toBe(1);
    const { data: ba } = await share(b, a);
    // B's own recipe only, not A's copy coming back.
    expect((await a.client.rpc("accept_share", { p_share: ba!.id })).data).toBe(1);
    for (let i = 0; i < 3; i++) {
      await a.client.rpc("sync_shared_books");
      await b.client.rpc("sync_shared_books");
    }
    const count = async (u: TestUser) =>
      (await u.client.from("recipes").select("id").eq("book_id", u.bookId)).data!.length;
    expect(await count(a)).toBe(2);
    expect(await count(b)).toBe(2);
  });
});

describe("shares", () => {
  it("reach the address the admin approved, not one the account changed to later", async () => {
    const mover = await createUser("fix-mover");
    const newAddress = `moved-${mover.id.slice(0, 8)}@test.local`;
    const { error } = await admin().auth.admin.updateUserById(mover.id, {
      email: newAddress,
      email_confirm: true,
    });
    expect(error).toBeNull();
    const { data: s } = await owner.client
      .from("shares")
      .insert({
        from_book_id: owner.bookId,
        from_user: owner.id,
        sender_name: "גיל",
        to_email: newAddress,
        recipe_ids: null,
      })
      .select("id")
      .single();
    await mover.client.auth.refreshSession();
    expect((await mover.client.from("shares").select("id").eq("id", s!.id)).data).toEqual([]);
    expect((await mover.client.rpc("accept_share", { p_share: s!.id })).error).not.toBeNull();
  });
});
