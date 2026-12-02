import { describe, expect, it } from "vitest";
import type { RecipeCard } from "@/lib/recipes/types";
import { normalizeHebrew } from "./hebrew";
import { parseHave, whatCanIMake } from "./pantry-match";

const recipe = (id: string, title: string, ingredientNames: string[]): RecipeCard => ({
  id,
  title,
  categoryId: null,
  categoryName: null,
  totalMinutes: null,
  imageUrl: null,
  searchText: title,
  warnings: [],
  // The library stores them normalized.
  ingredientNames: ingredientNames.map((n) => normalizeHebrew(n)),
  sourceUrl: null,
  tags: [],
  dishRole: null,
  usesOven: false,
  ovenTemp: null,
  usesStovetop: false,
  activeMinutes: null,
  makeAhead: false,
  diets: [],
  createdAt: null,
});

const book = [
  recipe("1", "מרק גזר", ["גזר", "בצל", "שמן זית", "מלח"]),
  recipe("2", "סלט גזר", ["גזר", "לימון", "שום"]),
  recipe("3", "שקשוקה", ["עגבנייה", "ביצה", "בצל", "פלפל"]),
  recipe("4", "פשטידת גזר ותרד", ["גזר", "תרד", "ביצה", "בצל", "גבינה"]),
];

describe("parseHave", () => {
  it("splits on commas, line breaks and ו, normalized", () => {
    expect(parseHave("גזר, בצל")).toEqual(["גזר", "בצל"]);
    expect(parseHave("גזרים ובצל\nביצים")).toEqual(["גזרימ", "בצל", "ביצימ"]);
    expect(parseHave(" , a ")).toEqual([]);
  });
});

describe("whatCanIMake", () => {
  it("returns only recipes that use everything named, fewest purchases first", () => {
    const out = whatCanIMake(book, parseHave("גזר"));
    expect(out.map((m) => m.recipe.title)).toEqual(["מרק גזר", "סלט גזר", "פשטידת גזר ותרד"]);
    // Staples (oil, salt) never count as missing.
    expect(out[0].missing).toEqual([normalizeHebrew("בצל")]);
    expect(out[0]).toMatchObject({ have: 1, total: 2 });
  });

  it("needs every ingredient named, and matches plurals", () => {
    const out = whatCanIMake(book, parseHave("גזרים, בצל"));
    expect(out.map((m) => m.recipe.title)).toEqual(["מרק גזר", "פשטידת גזר ותרד"]);
    expect(out[0].missing).toEqual([]);
    expect(out[1].missing).toEqual(["תרד", "ביצה", "גבינה"].map((n) => normalizeHebrew(n)));
  });

  it("finds nothing for nothing, or for an ingredient no recipe uses", () => {
    expect(whatCanIMake(book, [])).toEqual([]);
    expect(whatCanIMake(book, parseHave("אננס"))).toEqual([]);
    // בצל is not בצק.
    expect(whatCanIMake([recipe("9", "לחם", ["בצק", "מלח"])], parseHave("בצל"))).toEqual([]);
  });
});
