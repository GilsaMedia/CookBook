import { describe, expect, it } from "vitest";
import type { RecipeDetail } from "./types";
import {
  applyVersion,
  parseIngredients,
  parseSteps,
  pickVersion,
  type RecipeVersion,
} from "./versions";

const v = (id: string, isDefault = false): RecipeVersion => ({
  id,
  recipeId: "r",
  name: id,
  sourceCredit: "סבתא",
  ingredients: [
    {
      id: "i1",
      display_text: "1 כוס סוכר",
      quantity: null,
      unit: null,
      canonical_name: null,
      section: "other",
      optional: false,
    },
  ],
  steps: [{ id: "s1", text: "מערבבים" }],
  isDefault,
  proposedAt: null,
  decision: null,
  decisionNote: null,
});

describe("pickVersion", () => {
  it("prefers the one asked for, then the default, else the recipe", () => {
    const list = [v("a"), v("b", true)];
    expect(pickVersion(list, "a")?.id).toBe("a");
    expect(pickVersion(list, undefined)?.id).toBe("b");
    expect(pickVersion(list, "gone")?.id).toBe("b");
    expect(pickVersion(list, "original")).toBeNull();
    expect(pickVersion([v("a")], null)).toBeNull();
  });
});

describe("applyVersion", () => {
  const recipe = {
    id: "r",
    title: "עוגה",
    sourceName: "אתר",
    ingredients: [{ id: "x", displayText: "2 כוסות סוכר", optional: false }],
    steps: [{ id: "y", text: "אופים" }],
  } as unknown as RecipeDetail;

  it("swaps ingredients and steps, keeps the title, and keeps the credit", () => {
    const out = applyVersion(recipe, v("a"));
    expect(out.title).toBe("עוגה");
    expect(out.ingredients).toEqual([
      { id: "i1", displayText: "1 כוס סוכר", canonicalName: null, optional: false },
    ]);
    expect(out.steps).toEqual([{ id: "s1", text: "מערבבים" }]);
    expect(out.sourceName).toBe("סבתא");
  });
  it("returns the recipe itself without a version", () => {
    expect(applyVersion(recipe, null)).toBe(recipe);
  });
});

describe("parsing stored json", () => {
  it("drops malformed entries instead of throwing", () => {
    expect(parseIngredients("nope")).toEqual([]);
    expect(parseIngredients([{ id: "a", display_text: "x", unit: "kg" }, { id: 1 }, null])).toEqual(
      [
        {
          id: "a",
          display_text: "x",
          quantity: null,
          unit: null,
          canonical_name: null,
          section: "other",
          optional: false,
        },
      ],
    );
    expect(parseSteps([{ id: "a", text: "x" }, { text: "no id" }])).toEqual([
      { id: "a", text: "x" },
    ]);
  });
});
