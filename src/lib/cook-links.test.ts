import { describe, expect, it } from "vitest";
import { ingredientsInStep } from "./cook-links";

const ing = (id: string, displayText: string, canonicalName: string | null = null) => ({
  id,
  displayText,
  canonicalName,
});

const list = [
  ing("1", "2 כוסות עדשים כתומות, שטופות", "עדשים כתומות"),
  ing("2", "1 בצל גדול, קצוץ", "בצל"),
  ing("3", "2 גזרים, קלופים", "גזר"),
  ing("4", "3 שיני שום", "שום"),
  ing("5", "2 כפות שמן זית", "שמן זית"),
  ing("6", "1 כף שמן קנולה", "שמן קנולה"),
  ing("7", "מלח"),
];

const ids = (step: string) => ingredientsInStep(step, list).map((i) => i.id);

describe("ingredientsInStep", () => {
  it("finds an ingredient by name, plural, and with prefixes", () => {
    expect(ids("מטגנים את הבצל עד להזהבה")).toEqual(["2"]);
    expect(ids("מוסיפים גזרים וקצת שום")).toEqual(["3", "4"]);
    expect(ids("מוסיפים את הגזרים ולשום")).toEqual(["3", "4"]);
  });

  it("needs every word of a multi-word name, or its noun when that is unique", () => {
    expect(ids("מוסיפים עדשים כתומות")).toEqual(["1"]);
    expect(ids("מוסיפים את העדשים")).toEqual(["1"]);
  });

  it("doesn't guess between ingredients that share a noun", () => {
    expect(ids("מחממים שמן בסיר")).toEqual([]);
    expect(ids("מחממים שמן זית בסיר")).toEqual(["5"]);
  });

  it("uses the line itself when there's no canonical name", () => {
    expect(ids("מתבלים במלח")).toEqual(["7"]);
  });

  it("matches nothing in a step that names none", () => {
    expect(ids("מבשלים 30 דקות על אש קטנה")).toEqual([]);
    expect(ingredientsInStep("", list)).toEqual([]);
  });

  it("does not match inside unrelated words", () => {
    expect(ids("שומרים על החום")).toEqual([]);
  });
});
