"use client";

import { he } from "@/i18n/he";
import { clock, isDone, secondsLeft, type Timer } from "@/lib/timers";

const t = he.cook.timers;

/**
 * The running timers, above the step buttons: each with its time left,
 * pause / resume and dismiss. A finished one turns red and says so.
 */
export function TimersBar({
  timers,
  now,
  onToggle,
  onDismiss,
}: {
  timers: Timer[];
  now: number;
  onToggle: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  if (timers.length === 0) return null;
  return (
    <ul aria-label={t.running} className="flex shrink-0 flex-col gap-2 px-4 pt-2">
      {timers.map((timer) => {
        const done = isDone(timer, now);
        const paused = timer.pausedLeft !== null;
        return (
          <li
            key={timer.id}
            role={done ? "alert" : undefined}
            className={`flex items-center gap-3 rounded-2xl px-4 py-2 ring-1 ${
              done ? "bg-red-600 text-white ring-red-700" : "bg-white ring-rule"
            }`}
          >
            <span className="min-w-0 flex-1 truncate text-base">{timer.label}</span>
            <span
              className="text-xl font-bold tabular-nums"
              aria-label={done ? t.done : undefined}
              dir="ltr"
            >
              {done ? t.done : clock(secondsLeft(timer, now))}
            </span>
            {!done && (
              <button
                type="button"
                onClick={() => onToggle(timer.id)}
                aria-label={paused ? t.resume(timer.label) : t.pause(timer.label)}
                className="press flex h-11 min-w-11 items-center justify-center rounded-full px-3 text-sm font-semibold ring-1 ring-rule"
              >
                {paused ? t.resumeShort : t.pauseShort}
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(timer.id)}
              aria-label={t.dismiss(timer.label)}
              className="press flex size-11 items-center justify-center rounded-full text-xl"
            >
              ×
            </button>
          </li>
        );
      })}
    </ul>
  );
}
