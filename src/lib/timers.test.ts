import { describe, expect, it } from "vitest";
import { clock, findTimes, isDone, pause, resume, secondsLeft, type Timer } from "./timers";

const secs = (text: string) => findTimes(text).map((t) => t.seconds);

describe("findTimes", () => {
  it("reads numbers of minutes, seconds and hours", () => {
    expect(secs("מבשלים 25 דקות על אש בינונית")).toEqual([1500]);
    expect(secs("מערבבים 30 שניות")).toEqual([30]);
    expect(secs("אופים שעה")).toEqual([3600]);
    expect(secs("אופים שעתיים")).toEqual([7200]);
  });

  it("reads number words and halves", () => {
    expect(secs("מערבבים דקה")).toEqual([60]);
    expect(secs("מחכים שתי דקות")).toEqual([120]);
    expect(secs("אופים חצי שעה")).toEqual([1800]);
    expect(secs("מבשלים שעה וחצי")).toEqual([5400]);
    expect(secs("רבע שעה")).toEqual([900]);
  });

  it("takes the upper end of a range", () => {
    expect(secs("מטגנים 10-15 דקות")).toEqual([900]);
    expect(secs("5–7 דקות")).toEqual([420]);
  });

  it("finds several in one step, in order", () => {
    const found = findTimes("מטגנים 5 דקות, ואז אופים 40 דקות");
    expect(found.map((f) => f.seconds)).toEqual([300, 2400]);
    expect(found[0].label).toBe("5 דקות");
  });

  it("handles the written prefix and abbreviations", () => {
    expect(secs("כ־5 דקות")).toEqual([300]);
    expect(secs("10 דק׳")).toEqual([600]);
  });

  it("ignores what isn't a time", () => {
    expect(secs("מוסיפים דקות לעץ")).toEqual([]);
    expect(secs("מוסיפים 2 כפות סוכר")).toEqual([]);
    expect(secs("השעה היא חשובה")).toEqual([]);
  });
});

describe("clock", () => {
  it("formats minutes and hours", () => {
    expect(clock(270)).toBe("04:30");
    expect(clock(3725)).toBe("1:02:05");
    expect(clock(0)).toBe("00:00");
    expect(clock(0.2)).toBe("00:01");
  });
});

describe("timer state", () => {
  const t: Timer = { id: "a", label: "x", endsAt: 100_000, pausedLeft: null };
  it("counts down and finishes", () => {
    expect(secondsLeft(t, 40_000)).toBe(60);
    expect(isDone(t, 99_999)).toBe(false);
    expect(isDone(t, 100_000)).toBe(true);
  });
  it("pauses and resumes without losing time", () => {
    const paused = pause(t, 40_000);
    expect(secondsLeft(paused, 90_000)).toBe(60);
    expect(isDone(paused, 500_000)).toBe(false);
    const again = resume(paused, 200_000);
    expect(again.endsAt).toBe(260_000);
    expect(secondsLeft(again, 230_000)).toBe(30);
  });
});
