/**
 * Timers in steps (Phase 3). Cook mode finds the times a step mentions
 * ("25 דקות", "חצי שעה", "10-15 דקות") and offers a countdown for each.
 * Parsing is by Hebrew words; a range starts at its upper end (a cook
 * who says "10–15 minutes" wants to be told when it's surely done).
 */

export type StepTime = {
  /** Where in the step text, for highlighting. */
  start: number;
  end: number;
  seconds: number;
  /** As written: "25 דקות". */
  label: string;
};

const NUMBER_WORDS: Record<string, number> = {
  אחת: 1,
  אחד: 1,
  שתי: 2,
  שני: 2,
  שתיים: 2,
  שניים: 2,
  שלוש: 3,
  שלושה: 3,
  ארבע: 4,
  ארבעה: 4,
  חמש: 5,
  חמישה: 5,
  שש: 6,
  שישה: 6,
  שבע: 7,
  שבעה: 7,
  שמונה: 8,
  תשע: 9,
  תשעה: 9,
  עשר: 10,
  עשרה: 10,
};

const UNIT = String.raw`(?<unit>שעות|שעה|שעתיים|דקות|דקה|דק[׳']?|שניות|שנייה|שניה|שנ[׳']?)`;
const NUM = String.raw`(?:\d+(?:[.,]\d+)?|חצי|רבע|${Object.keys(NUMBER_WORDS).join("|")})`;
// "10-15 דקות", "25 דקות", "דקה", "חצי שעה", "שעתיים", "שעה וחצי"
const TIME = new RegExp(
  String.raw`(?<![\p{L}\d])(?:(?<a>${NUM})(?:\s*[-–]\s*(?<b>${NUM}))?\s+)?${UNIT}(?<half>\s+וחצי)?(?![\p{L}])`,
  "gu",
);

const value = (raw: string): number => {
  if (raw === "חצי") return 0.5;
  if (raw === "רבע") return 0.25;
  if (raw in NUMBER_WORDS) return NUMBER_WORDS[raw];
  return Number(raw.replace(",", "."));
};

/** The times a step mentions, in text order. */
export function findTimes(text: string): StepTime[] {
  const out: StepTime[] = [];
  for (const m of text.matchAll(TIME)) {
    const unit = m.groups!.unit;
    const a = m.groups!.a;
    const b = m.groups!.b;
    let per: number;
    let amount: number;
    if (unit.startsWith("שע")) per = 3600;
    else if (unit.startsWith("דק")) per = 60;
    else per = 1;
    if (unit === "שעתיים") amount = 2;
    else if (a === undefined) amount = 1;
    else amount = Math.max(value(a), b ? value(b) : 0);
    if (m.groups!.half) amount += 0.5;
    // "ל־2 דקות" is fine; a bare plural unit with no amount ("דקות") isn't a time.
    if (a === undefined && /^(שעות|דקות|שניות)$/.test(unit)) continue;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const seconds = Math.round(amount * per);
    if (seconds < 5 || seconds > 24 * 3600) continue;
    out.push({
      start: m.index!,
      end: m.index! + m[0].length,
      seconds,
      label: m[0].trim(),
    });
  }
  return out;
}

/** "1:05:09" or "04:30". */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

/** A running timer: absolute end time, so it survives a re-render or a reload. */
export type Timer = {
  id: string;
  /** What it's for ("25 דקות · שלב 3"). */
  label: string;
  endsAt: number;
  /** Set while paused: how many ms were left. */
  pausedLeft: number | null;
};

export const secondsLeft = (t: Timer, now: number) =>
  Math.max(0, (t.pausedLeft ?? t.endsAt - now) / 1000);

export const pause = (t: Timer, now: number): Timer =>
  t.pausedLeft === null ? { ...t, pausedLeft: Math.max(0, t.endsAt - now) } : t;

export const resume = (t: Timer, now: number): Timer =>
  t.pausedLeft === null ? t : { ...t, endsAt: now + t.pausedLeft, pausedLeft: null };

export const isDone = (t: Timer, now: number) => t.pausedLeft === null && t.endsAt <= now;
