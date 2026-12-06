import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
let uploadError: Error | null = null;
let insertError: Error | null = null;

vi.mock("@/lib/supabase/client", () => ({
  supabase: () => ({
    storage: {
      from: () => ({
        upload: async (path: string) => {
          calls.push(`upload ${path}`);
          return { error: uploadError };
        },
        remove: async (paths: string[]) => {
          calls.push(`remove ${paths.join(",")}`);
          return { error: null };
        },
        createSignedUrl: async (path: string) => ({
          data: { signedUrl: `https://signed/${path}` },
          error: null,
        }),
      }),
    },
    from: () => ({
      select: () => ({
        eq: async () => ({ data: [{ id: "old", storage_path: "b/r/old.jpg" }], error: null }),
      }),
      delete: () => ({
        in: async () => {
          calls.push("delete rows");
          return { error: null };
        },
      }),
      insert: async () => {
        calls.push("insert row");
        return { error: insertError };
      },
    }),
  }),
}));

import { replaceRecipePhoto } from "./photos";

beforeEach(() => {
  calls.length = 0;
  uploadError = null;
  insertError = null;
});

describe("replaceRecipePhoto", () => {
  it("uploads the new file before the old one is removed", async () => {
    const url = await replaceRecipePhoto("b", "r", btoa("jpeg"));
    expect(calls[0]).toMatch(/^upload b\/r\/.+\.jpg$/);
    expect(calls.slice(1)).toEqual(["delete rows", "remove b/r/old.jpg", "insert row"]);
    expect(url).toMatch(/^https:\/\/signed\/b\/r\//);
  });

  it("keeps the old photo when the upload fails", async () => {
    uploadError = new Error("nope");
    await expect(replaceRecipePhoto("b", "r", btoa("jpeg"))).rejects.toThrow("nope");
    expect(calls).toEqual([expect.stringMatching(/^upload /)]);
  });

  it("cleans up the new file when saving its row fails", async () => {
    insertError = new Error("row");
    await expect(replaceRecipePhoto("b", "r", btoa("jpeg"))).rejects.toThrow("row");
    expect(calls.at(-1)).toMatch(/^remove b\/r\/.+\.jpg$/);
  });
});
