import { describe, expect, it } from "vitest";
import type { DishRole, RecipeCard } from "@/lib/recipes/types";
import { buildMenu, isHeavy, itemsSaved, missingSlots, slotOf } from "./builder";

let n = 0;
const dish = (
  title: string,
  dishRole: DishRole,
  extra: Partial<RecipeCard> & { ing?: string[] } = {},
): RecipeCard => {
  const { ing = [], ...rest } = extra;
  return {
    id: `r${++n}`,
    title,
    categoryId: null,
    categoryName: null,
    totalMinutes: 30,
    imageUrl: null,
    searchText: title,
    warnings: [],
    ingredientNames: ing,
    sourceUrl: null,
    tags: [],
    dishRole,
    usesOven: false,
    ovenTemp: null,
    usesStovetop: false,
    activeMinutes: null,
    makeAhead: false,
    diets: [],
    createdAt: null,
    ...rest,
  };
};

const book = [
  dish("שניצל", "main", { ing: ["חזה עוף", "פירורי לחם"] }),
  dish("צלי בקר", "main", { ing: ["בקר"], usesOven: true, totalMinutes: 180 }),
  dish("עוף בתנור", "main", { ing: ["חזה עוף", "תפוחי אדמה"], usesOven: true }),
  dish("מרק עוף", "soup", { ing: ["חזה עוף", "גזר"], makeAhead: true }),
  dish("מרק עדשים", "soup", { ing: ["עדשים"] }),
  dish("סלט גזר", "salad", { ing: ["גזר"], makeAhead: true }),
  dish("סלט ירקות", "salad", { ing: ["מלפפון", "עגבנייה"] }),
  dish("סלט כרוב", "salad", { ing: ["כרוב"] }),
  dish("אורז", "side", { ing: ["אורז"] }),
  dish("עוגת שוקולד", "dessert", { ing: ["שוקולד"] }),
];

describe("slots", () => {
  it("maps a dish to its slot, sides included", () => {
    expect(slotOf(book[3])).toBe("first");
    expect(slotOf(book[8])).toBe("side");
  });
  it("counts what a friday meal still lacks", () => {
    expect(missingSlots([book[0], book[3]], "friday").sort()).toEqual(
      ["dessert", "salad", "salad", "side"].sort(),
    );
  });
});

describe("buildMenu", () => {
  it("fills missing courses, never repeating a dish or the base", () => {
    const menu = buildMenu({ recipes: book, base: [book[0]], kind: "friday", maxOven: 2 });
    const slots = menu.map((p) => p.slot);
    expect(slots).toEqual(["first", "salad", "salad", "side", "dessert"]);
    const ids = menu.map((p) => p.recipe.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(book[0].id);
  });

  it("prefers dishes that share ingredients and says how many", () => {
    const menu = buildMenu({ recipes: book, base: [book[0]], kind: "friday", maxOven: 2 });
    const first = menu.find((p) => p.slot === "first")!;
    expect(first.recipe.title).toBe("מרק עוף");
    expect(first.reasons).toContainEqual({ kind: "shares", count: 1, names: ["חזה עוף"] });
    expect(first.reasons).toContainEqual({ kind: "ahead" });
  });

  it("never adds a second heavy main", () => {
    const heavyBase = [book[1]];
    expect(isHeavy(book[1])).toBe(true);
    const menu = buildMenu({ recipes: book, base: heavyBase, kind: "holiday", maxOven: 5 });
    const mains = menu.filter((p) => p.slot === "main");
    expect(mains.every((p) => !isHeavy(p.recipe))).toBe(true);
    expect(mains.map((p) => p.recipe.title)).toEqual(["שניצל"]);
  });

  it("respects the oven limit, the base's dishes included", () => {
    const menu = buildMenu({ recipes: book, base: [], kind: "weekday", maxOven: 0 });
    expect(menu.some((p) => p.recipe.usesOven)).toBe(false);
    expect(menu.find((p) => p.slot === "main")!.recipe.title).toBe("שניצל");
  });

  it("never suggests a recipe with an excluded ingredient", () => {
    const flagged = book.map((r) => (r.title === "שניצל" ? { ...r, warnings: ["אגוזים"] } : r));
    const menu = buildMenu({ recipes: flagged, base: [], kind: "weekday", maxOven: 0 });
    expect(menu.find((p) => p.slot === "main")).toBeUndefined();
  });

  it("keeps locked dishes and moves on from skipped ones", () => {
    const first = buildMenu({ recipes: book, base: [book[0]], kind: "friday", maxOven: 2 });
    const salad = first.find((p) => p.slot === "salad")!;
    const swapped = buildMenu({
      recipes: book,
      base: [book[0]],
      kind: "friday",
      maxOven: 2,
      locked: first.filter((p) => p.recipe.id !== salad.recipe.id).map((p) => p.recipe.id),
      skip: [salad.recipe.id],
    });
    expect(swapped.map((p) => p.recipe.id)).not.toContain(salad.recipe.id);
    for (const p of first.filter((x) => x.recipe.id !== salad.recipe.id))
      expect(swapped.map((s) => s.recipe.id)).toContain(p.recipe.id);
    expect(swapped).toHaveLength(first.length);
  });

  it("is the same every time, and avoids what didn't work", () => {
    const a = buildMenu({ recipes: book, base: [], kind: "friday", maxOven: 2 });
    const b = buildMenu({ recipes: book, base: [], kind: "friday", maxOven: 2 });
    expect(a.map((p) => p.recipe.id)).toEqual(b.map((p) => p.recipe.id));
    const noSoup = buildMenu({
      recipes: book,
      base: [],
      kind: "friday",
      maxOven: 2,
      didnt: new Set([book[3].id]),
    });
    expect(noSoup.find((p) => p.slot === "first")!.recipe.title).toBe("מרק עדשים");
  });
});

describe("with a kitchen", () => {
  const hot = dish("צלי חם", "main", { usesOven: true, ovenTemp: 220 });
  const cool = dish("עוגת אפייה", "dessert", { usesOven: true, ovenTemp: 140 });
  const fruit = dish("סלט פירות", "dessert");
  const run = (ovens: number, recipes = [cool, fruit]) =>
    buildMenu({
      recipes,
      base: [hot],
      kind: "holiday",
      maxOven: 5,
      kitchen: { ovens, burners: 4 },
    })
      .filter((p) => p.slot === "dessert")
      .map((p) => p.recipe.title);

  it("won't suggest a second oven temperature for one oven", () => {
    expect(run(1)).toEqual(["סלט פירות"]);
    expect(run(1, [cool])).toEqual([]);
  });

  it("does with two ovens", () => {
    expect(run(2, [cool])).toEqual(["עוגת אפייה"]);
  });
});

describe("itemsSaved", () => {
  it("counts ingredients bought once for several dishes, staples aside", () => {
    expect(itemsSaved([book[0], book[2], book[3]])).toBe(2);
    expect(itemsSaved([book[9]])).toBe(0);
  });
});
