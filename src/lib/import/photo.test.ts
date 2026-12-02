import { describe, expect, it } from "vitest";
import { fitWithin, MAX_PHOTO_BASE64, PHOTO_ATTEMPTS } from "./photo";

describe("fitWithin", () => {
  it("shrinks the long side to the limit, keeping the shape", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });
  it("never enlarges", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
  it("never reaches zero", () => {
    expect(fitWithin(10000, 1, 1600).height).toBe(1);
  });
});

describe("attempts", () => {
  it("get smaller each time, and the limit leaves room under the job's", () => {
    for (let i = 1; i < PHOTO_ATTEMPTS.length; i++) {
      const a = PHOTO_ATTEMPTS[i - 1];
      const b = PHOTO_ATTEMPTS[i];
      expect(b.max <= a.max && b.quality <= a.quality).toBe(true);
    }
    expect(MAX_PHOTO_BASE64).toBeLessThan(2_000_000);
  });
});
