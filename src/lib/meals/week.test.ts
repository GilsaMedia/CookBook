import { describe, expect, it } from "vitest";
import { addDays, mealsByDay, weekDays, weekRange, weekStart } from "./week";

describe("weeks", () => {
  it("starts on Sunday", () => {
    // 2026-12-04 is a Friday.
    expect(weekStart("2026-12-04")).toBe("2026-11-29");
    expect(weekStart("2026-11-29")).toBe("2026-11-29");
    expect(weekStart("2026-12-05")).toBe("2026-11-29");
    expect(weekStart("2026-12-06")).toBe("2026-12-06");
  });

  it("lists seven days, across a month and a year end", () => {
    expect(weekDays("2026-11-29")).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(weekDays("2026-12-27")[6]).toBe("2027-01-02");
  });

  it("adds days across the clock change without drifting", () => {
    expect(addDays("2026-10-24", 2)).toBe("2026-10-26");
    expect(addDays("2026-03-26", 3)).toBe("2026-03-29");
    expect(addDays("2026-12-01", -7)).toBe("2026-11-24");
  });

  it("groups meals by day and ignores other days and undated meals", () => {
    const days = weekDays("2026-11-29");
    const meals = [
      { id: "a", date: "2026-12-04" },
      { id: "b", date: "2026-12-04" },
      { id: "c", date: "2026-12-20" },
      { id: "d", date: null },
    ];
    const by = mealsByDay(meals, days);
    expect(by.get("2026-12-04")!.map((m) => m.id)).toEqual(["a", "b"]);
    expect(by.get("2026-12-01")).toEqual([]);
    expect([...by.values()].flat()).toHaveLength(2);
  });

  it("writes the range for a heading", () => {
    expect(weekRange("2026-11-29")).toBe("29.11 – 5.12");
  });
});
