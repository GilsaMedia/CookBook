import { describe, expect, it } from "vitest";
import { fitsKitchen, kitchenWarnings, ovensNeeded, type Kitchen } from "./kitchen";

const dish = (title: string, o: Partial<Parameters<typeof kitchenWarnings>[0][number]> = {}) => ({
  title,
  usesOven: false,
  ovenTemp: null,
  usesStovetop: false,
  activeMinutes: null,
  makeAhead: false,
  ...o,
});

const one: Kitchen = { ovens: 1, burners: 4 };

describe("ovensNeeded", () => {
  it("shares an oven between close temperatures", () => {
    expect(
      ovensNeeded([
        dish("a", { usesOven: true, ovenTemp: 180 }),
        dish("b", { usesOven: true, ovenTemp: 190 }),
      ]),
    ).toBe(1);
    expect(
      ovensNeeded([
        dish("a", { usesOven: true, ovenTemp: 160 }),
        dish("b", { usesOven: true, ovenTemp: 220 }),
      ]),
    ).toBe(2);
  });
  it("lets a dish with no temperature join any oven", () => {
    expect(
      ovensNeeded([dish("a", { usesOven: true }), dish("b", { usesOven: true, ovenTemp: 200 })]),
    ).toBe(1);
    expect(ovensNeeded([dish("a", { usesOven: true })])).toBe(1);
    expect(ovensNeeded([dish("a")])).toBe(0);
  });
  it("groups a run of temperatures the way a cook would", () => {
    const temps = [150, 170, 200, 230];
    const need = (list: number[]) =>
      ovensNeeded(list.map((t) => dish(String(t), { usesOven: true, ovenTemp: t })));
    // Each oven holds what's within 25° of its first dish: 150+170, 200, 230.
    expect(need(temps)).toBe(3);
    expect(need([150, 170, 190])).toBe(2);
  });
});

describe("kitchenWarnings", () => {
  const cake = dish("עוגה", { usesOven: true, ovenTemp: 170, activeMinutes: 30 });
  const roast = dish("צלי", { usesOven: true, ovenTemp: 220, activeMinutes: 40 });

  it("warns about two oven temperatures with one oven, not with two", () => {
    const w = kitchenWarnings([cake, roast], one);
    expect(w).toEqual([
      { kind: "oven", titles: ["עוגה", "צלי"], temps: [170, 220], have: 1, need: 2 },
    ]);
    expect(kitchenWarnings([cake, roast], { ovens: 2, burners: 4 })).toEqual([]);
  });

  it("warns when there are more pots than burners", () => {
    const pots = ["a", "b", "c"].map((t) => dish(t, { usesStovetop: true }));
    expect(kitchenWarnings(pots, { ovens: 1, burners: 2 })).toEqual([
      { kind: "burners", titles: ["a", "b", "c"], have: 2 },
    ]);
  });

  it("warns about a heavy load and names what can be made ahead", () => {
    const dishes = [
      dish("a", { activeMinutes: 80 }),
      dish("b", { activeMinutes: 90, makeAhead: true }),
    ];
    expect(kitchenWarnings(dishes, one)).toEqual([{ kind: "load", minutes: 170, ahead: ["b"] }]);
  });

  it("is quiet for an easy meal", () => {
    expect(kitchenWarnings([dish("a", { activeMinutes: 20 })], one)).toEqual([]);
  });
});

describe("fitsKitchen", () => {
  it("refuses a dish that would need another oven or burner", () => {
    const hot = dish("hot", { usesOven: true, ovenTemp: 220 });
    const cool = dish("cool", { usesOven: true, ovenTemp: 150 });
    expect(fitsKitchen([hot], cool, one)).toBe(false);
    expect(fitsKitchen([hot], cool, { ovens: 2, burners: 4 })).toBe(true);
    const pot = dish("pot", { usesStovetop: true });
    expect(fitsKitchen([pot], pot, { ovens: 1, burners: 1 })).toBe(false);
  });
});
