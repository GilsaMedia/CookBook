import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cleanupUsers, createUser, type TestUser } from "./helpers";

// The kitchen (migration 20261203100000_kitchen.sql): ovens and burners of a
// book, set by its owner, within sane limits.

let owner: TestUser;
let member: TestUser;

beforeAll(async () => {
  [owner, member] = await Promise.all([createUser("kit-owner"), createUser("kit-member")]);
  await admin()
    .from("book_members")
    .insert({ book_id: owner.bookId, user_id: member.id, role: "contributor" });
});

afterAll(cleanupUsers);

describe("kitchen", () => {
  it("starts with one oven and four burners; the owner changes them, members only read", async () => {
    const start = await member.client
      .from("books")
      .select("ovens, burners")
      .eq("id", owner.bookId)
      .single();
    expect(start.data).toEqual({ ovens: 1, burners: 4 });

    const set = await owner.client
      .from("books")
      .update({ ovens: 2, burners: 6 })
      .eq("id", owner.bookId)
      .select("ovens, burners")
      .single();
    expect(set.data).toEqual({ ovens: 2, burners: 6 });

    const denied = await member.client
      .from("books")
      .update({ ovens: 4 })
      .eq("id", owner.bookId)
      .select();
    expect(denied.data ?? []).toEqual([]);
  });

  it("refuses numbers that make no sense", async () => {
    for (const change of [{ ovens: 0 }, { ovens: 5 }, { burners: 0 }, { burners: 9 }]) {
      const r = await owner.client.from("books").update(change).eq("id", owner.bookId);
      expect(r.error).not.toBeNull();
    }
  });
});
