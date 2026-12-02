import { he } from "@/i18n/he";
import type { KitchenWarning } from "@/lib/meals/kitchen";

const t = he.kitchen;

const text = (w: KitchenWarning): string => {
  switch (w.kind) {
    case "oven":
      return t.ovenClash(w.titles.join(", "), w.temps, w.have);
    case "burners":
      return t.burnersClash(w.titles.length, w.have);
    case "load":
      return t.loadWarning(w.minutes, w.ahead);
  }
};

/** Clashes and overloads in a meal, in plain words; nothing when there are none. */
export function KitchenWarnings({ warnings }: { warnings: KitchenWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul
      aria-label={t.title}
      className="flex flex-col gap-1 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200"
    >
      {warnings.map((w, i) => (
        <li key={i}>{text(w)}</li>
      ))}
    </ul>
  );
}
