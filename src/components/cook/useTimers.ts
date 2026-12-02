"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isDone, pause, resume, type Timer } from "@/lib/timers";

const key = (recipeId: string) => `cookbook.timers.${recipeId}`;

function load(recipeId: string): Timer[] {
  try {
    const raw = window.sessionStorage.getItem(key(recipeId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list)
      ? list.filter(
          (t): t is Timer =>
            t &&
            typeof t.id === "string" &&
            typeof t.label === "string" &&
            typeof t.endsAt === "number",
        )
      : [];
  } catch {
    return [];
  }
}

/** A short beep, so a timer is heard over the stove fan. Silent where audio is blocked. */
function beep() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.2;
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.35);
      osc.stop(ctx.currentTime + i * 0.35 + 0.2);
    }
    setTimeout(() => void ctx.close(), 1500);
  } catch {
    // No audio: the banner and vibration still tell the cook.
  }
}

/**
 * The cook's running timers for one recipe. They're kept in the tab's
 * session storage (absolute end times), so reloading or leaving and coming
 * back doesn't lose them. A finished timer beeps and vibrates once, then
 * waits to be dismissed.
 */
export function useTimers(recipeId: string) {
  const [timers, setTimers] = useState<Timer[]>(() =>
    typeof window === "undefined" ? [] : load(recipeId),
  );
  const [now, setNow] = useState(() => Date.now());
  const rang = useRef(new Set<string>());

  useEffect(() => {
    try {
      window.sessionStorage.setItem(key(recipeId), JSON.stringify(timers));
    } catch {
      // Private mode: timers still run, they just don't survive a reload.
    }
  }, [recipeId, timers]);

  useEffect(() => {
    if (timers.length === 0) return;
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, [timers.length]);

  useEffect(() => {
    for (const t of timers) {
      if (isDone(t, now) && !rang.current.has(t.id)) {
        rang.current.add(t.id);
        beep();
        try {
          navigator.vibrate?.([300, 150, 300, 150, 300]);
        } catch {
          // Not everywhere.
        }
      }
    }
  }, [timers, now]);

  const start = useCallback((label: string, seconds: number) => {
    const at = Date.now();
    setNow(at);
    setTimers((list) => [
      ...list,
      { id: crypto.randomUUID(), label, endsAt: at + seconds * 1000, pausedLeft: null },
    ]);
  }, []);

  const toggle = useCallback((id: string) => {
    const at = Date.now();
    setTimers((list) =>
      list.map((t) => (t.id !== id ? t : t.pausedLeft === null ? pause(t, at) : resume(t, at))),
    );
  }, []);

  const dismiss = useCallback((id: string) => {
    setTimers((list) => list.filter((t) => t.id !== id));
  }, []);

  return { timers, now, start, toggle, dismiss };
}
