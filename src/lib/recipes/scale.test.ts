import { describe, expect, it } from "vitest";
import { formatAmount, scaleFactor, scaleText, stepServings } from "./scale";

describe("scaleText", () => {
  it("doubles a whole number and keeps the rest of the line", () => {
    expect(scaleText("2 כוסות עדשים כתומות, שטופות", 2)).toBe("4 כוסות עדשים כתומות, שטופות");
  });
  it("handles fractions and halves", () => {
    expect(scaleText("1/2 כפית מלח", 3)).toBe("1½ כפית מלח");
    expect(scaleText("½ כוס סוכר", 1.5)).toBe("¾ כוס סוכר");
    expect(scaleText("1 1/2 כוסות קמח", 2)).toBe("3 כוסות קמח");
  });
  it("scales both ends of a range", () => {
    expect(scaleText("2-3 שיני שום", 2)).toBe("4-6 שיני שום");
  });
  it("leaves lines with no leading amount alone", () => {
    expect(scaleText("מלח ופלפל", 2)).toBe("מלח ופלפל");
    expect(scaleText("שמן זית ל-2 כפות", 2)).toBe("שמן זית ל-2 כפות");
  });
  it("leaves a line alone at factor 1 or a bad factor", () => {
    expect(scaleText("2 בצלים", 1)).toBe("2 בצלים");
    expect(scaleText("2 בצלים", 0)).toBe("2 בצלים");
    expect(scaleText("2 בצלים", NaN)).toBe("2 בצלים");
  });
  it("rounds to at most two decimals", () => {
    expect(scaleText("100 גרם קמח", 1 / 3)).toBe("33.33 גרם קמח");
  });
});

describe("helpers", () => {
  it("formats quarters as glyphs", () => {
    expect(formatAmount(0.5)).toBe("½");
    expect(formatAmount(2.25)).toBe("2¼");
    expect(formatAmount(4)).toBe("4");
  });
  it("steps within bounds", () => {
    expect(stepServings(1, -1)).toBe(1);
    expect(stepServings(99, 1)).toBe(99);
    expect(stepServings(4, 1)).toBe(5);
  });
  it("computes the factor", () => {
    expect(scaleFactor(4, 6)).toBe(1.5);
    expect(scaleFactor(null, 6)).toBe(1);
  });
});
