import { afterEach, describe, expect, it, vi } from "vitest";
import { createStore, knownOffline, looksOffline, type Backend } from "./offline";

const memory = (): Backend & { map: Map<string, unknown> } => {
  const map = new Map<string, unknown>();
  return {
    map,
    get: async (k) => map.get(k),
    set: async (k, v) => void map.set(k, v),
    clear: async () => map.clear(),
  };
};

describe("offline store", () => {
  it("returns what the same user saved", async () => {
    const store = createStore(memory(), async () => "u1");
    await store.save("library", { recipes: [1, 2] });
    const got = await store.load<{ recipes: number[] }>("library");
    expect(got?.data.recipes).toEqual([1, 2]);
    expect(Date.parse(got!.savedAt)).not.toBeNaN();
  });

  it("never shows one user's entries to another", async () => {
    const backend = memory();
    await createStore(backend, async () => "u1").save("library", { secret: true });
    expect(await createStore(backend, async () => "u2").load("library")).toBeNull();
    expect(await createStore(backend, async () => null).load("library")).toBeNull();
  });

  it("saves nothing when signed out, and clears everything on request", async () => {
    const backend = memory();
    await createStore(backend, async () => null).save("a", 1);
    expect(backend.map.size).toBe(0);
    const store = createStore(backend, async () => "u1");
    await store.save("a", 1);
    await store.clear();
    expect(await store.load("a")).toBeNull();
  });

  it("survives a broken backend", async () => {
    const broken: Backend = {
      get: async () => {
        throw new Error("blocked");
      },
      set: async () => {
        throw new Error("full");
      },
      clear: async () => {
        throw new Error("blocked");
      },
    };
    const store = createStore(broken, async () => "u1");
    await expect(store.save("a", 1)).resolves.toBeUndefined();
    await expect(store.load("a")).resolves.toBeNull();
    await expect(store.clear()).resolves.toBeUndefined();
  });
});

describe("looksOffline", () => {
  it("recognizes a failed fetch, not a refusal", () => {
    expect(looksOffline(new TypeError("Failed to fetch"))).toBe(true);
    expect(looksOffline({ message: "TypeError: Failed to fetch" })).toBe(true);
    expect(looksOffline(new Error("NetworkError when attempting to fetch resource."))).toBe(true);
    expect(looksOffline(new Error("permission denied for table recipes"))).toBe(false);
    expect(looksOffline({ message: "JWT expired" })).toBe(false);
  });
});

describe("knownOffline", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("follows what the browser says", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(knownOffline()).toBe(true);
    expect(looksOffline(new Error("anything"))).toBe(true);
    vi.stubGlobal("navigator", { onLine: true });
    expect(knownOffline()).toBe(false);
    expect(looksOffline(new Error("permission denied"))).toBe(false);
  });
});
