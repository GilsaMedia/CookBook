import { describe, expect, it } from "vitest";
import { dietsOf, fits } from "./diet";

const d = (...names: string[]) => dietsOf(names.map((name) => ({ name })));

describe("dietsOf", () => {
  it("calls a plain vegetable dish vegan, vegetarian, gluten- and dairy-free", () => {
    expect(d("גזר", "בצל", "שמן זית", "מלח")).toEqual([
      "vegetarian",
      "vegan",
      "glutenFree",
      "dairyFree",
    ]);
  });

  it("knows meat and fish are not vegetarian", () => {
    expect(d("חזה עוף", "בצל")).toEqual(["glutenFree", "dairyFree"]);
    expect(d("פילה סלמון", "לימון")).not.toContain("vegetarian");
    expect(dietsOf([{ name: "משהו", section: "meat_fish" }])).not.toContain("vegetarian");
  });

  it("doesn't mistake chocolate or cereal for meat or fish", () => {
    expect(d("שוקולד מריר")).toContain("vegetarian");
    expect(d("דגני בוקר")).toContain("vegetarian");
    expect(d("דג בקלה")).not.toContain("vegetarian");
    expect(d("שוק עוף")).not.toContain("vegetarian");
  });

  it("knows dairy, eggs and honey are not vegan, and only dairy breaks dairy-free", () => {
    expect(d("חמאה", "קמח")).toEqual(["vegetarian"]);
    expect(d("ביצים", "סוכר")).toEqual(["vegetarian", "glutenFree", "dairyFree"]);
    expect(d("דבש", "תה")).toEqual(["vegetarian", "glutenFree", "dairyFree"]);
  });

  it("finds gluten, but not in almond flour or in leaves", () => {
    expect(d("קמח", "סוכר")).not.toContain("glutenFree");
    expect(d("פסטה", "עגבניות")).not.toContain("glutenFree");
    expect(d("רוטב סויה")).not.toContain("glutenFree");
    expect(d("קמח שקדים", "ביצים")).toContain("glutenFree");
    expect(d("עלי בייבי", "עגבנייה")).toContain("glutenFree");
    expect(d("עלי בצק פילו")).not.toContain("glutenFree");
  });

  it("says nothing about a recipe with no ingredients", () => {
    expect(dietsOf([])).toEqual([]);
  });
});

describe("fits", () => {
  it("needs every diet asked for", () => {
    expect(fits(["vegetarian", "glutenFree"], ["vegetarian"])).toBe(true);
    expect(fits(["vegetarian"], ["vegetarian", "vegan"])).toBe(false);
    expect(fits([], [])).toBe(true);
  });
});
