import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { authorized, createAiServer, MAX_PHOTO_BYTES, parseJob, writePhoto } from "./server.mjs";

const SECRET = "s".repeat(40);

describe("authorized", () => {
  it("accepts only the exact bearer secret", () => {
    expect(authorized(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(authorized(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(authorized(SECRET, SECRET)).toBe(false);
    expect(authorized(undefined, SECRET)).toBe(false);
  });

  it("refuses everything when the secret is missing or short", () => {
    expect(authorized("Bearer ", "")).toBe(false);
    expect(authorized("Bearer short", "short")).toBe(false);
  });
});

describe("parseJob", () => {
  it("accepts known tasks only", () => {
    expect(parseJob({ task: "structure_recipe", input: "מרק" }).error).toBeUndefined();
    expect(
      parseJob({ task: "structure_video", input: "https://vt.tiktok.com/x/" }).error,
    ).toBeUndefined();
    expect(parseJob({ task: "find_recipe_page", input: "סלט וולדורף" }).error).toBeUndefined();
    expect(parseJob({ task: "find_recipe_page", input: "x".repeat(1_001) }).error).toBe("too_long");
    expect(parseJob({ task: "write_my_essay", input: "x" }).error).toBe("unknown_task");
    expect(parseJob({ task: "__proto__", input: "x" }).error).toBe("unknown_task");
    expect(parseJob({ task: "structure_recipe", input: "" }).error).toBe("bad_request");
    expect(parseJob({ task: "structure_recipe", input: "x".repeat(20_001) }).error).toBe(
      "too_long",
    );
  });
});

describe("explain_menu", () => {
  it("is a known task with a small size limit", () => {
    expect(parseJob({ task: "explain_menu", input: "{}" }).error).toBeUndefined();
    expect(parseJob({ task: "explain_menu", input: "x".repeat(4_001) }).error).toBe("too_long");
  });
});

describe("photo jobs", () => {
  const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n)]);
  const folder = () => mkdtempSync(path.join(tmpdir(), "photo-test-"));

  it("is a known task with a base64 size limit", () => {
    expect(parseJob({ task: "structure_photo", input: "AAAA" }).error).toBeUndefined();
    expect(parseJob({ task: "structure_photo", input: "A".repeat(2_000_001) }).error).toBe(
      "too_long",
    );
  });

  it("saves a real JPEG as photo.jpg", () => {
    const dir = folder();
    try {
      const file = writePhoto(jpeg(100).toString("base64"), dir);
      expect(path.basename(file)).toBe("photo.jpg");
      expect(readFileSync(file).length).toBe(104);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses anything that isn't a JPEG, isn't base64, or is too big", () => {
    const dir = folder();
    try {
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]).toString("base64");
      expect(() => writePhoto(png, dir)).toThrow("wrong_type");
      expect(() => writePhoto("not base64!", dir)).toThrow("bad_request");
      expect(() => writePhoto(jpeg(MAX_PHOTO_BYTES).toString("base64"), dir)).toThrow("too_large");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("server", () => {
  const start = () =>
    new Promise((resolve) => {
      const server = createAiServer({
        secret: SECRET,
        run: async (_t, input) => ({ result: { echoed: input.length } }),
      });
      server.listen(0, "127.0.0.1", () => resolve(server));
    });
  const call = (server, init) =>
    fetch(`http://127.0.0.1:${server.address().port}/v1/run`, { method: "POST", ...init });

  it("rejects a request without the secret, runs one with it", async () => {
    const server = await start();
    try {
      const body = JSON.stringify({ task: "structure_recipe", input: "abc" });
      expect((await call(server, { body })).status).toBe(401);
      const ok = await call(server, { body, headers: { authorization: `Bearer ${SECRET}` } });
      expect(ok.status).toBe(200);
      expect(await ok.json()).toEqual({ result: { echoed: 3 } });
    } finally {
      server.close();
    }
  });
});
