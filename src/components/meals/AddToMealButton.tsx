"use client";

import { useState } from "react";
import { he } from "@/i18n/he";
import { useTray } from "./TrayProvider";

/**
 * "הוספה לארוחה +" on the recipe page: onto the tray, once ("כבר בארוחה ✓").
 * Only for a recipe in the book chosen on this device: the tray, and who
 * may plan, are that book's.
 */
export function AddToMealButton({
  recipeId,
  bookId = null,
}: {
  recipeId: string;
  /** The recipe's book; null when unknown (the demo). */
  bookId?: string | null;
}) {
  const tray = useTray();
  const [state, setState] = useState<"idle" | "busy" | "added" | "failed">("idle");
  if (!tray.canPlan || (bookId && tray.bookId && bookId !== tray.bookId)) return null;
  const inMeal = tray.has(recipeId);

  async function add() {
    setState("busy");
    try {
      await tray.add(recipeId);
      setState("added");
    } catch {
      setState("failed");
    }
  }

  return (
    <button
      type="button"
      disabled={state === "busy" || inMeal}
      onClick={add}
      className="press h-12 flex-1 rounded-full bg-accent px-5 text-base font-semibold text-white disabled:opacity-60"
    >
      {state === "added"
        ? he.meals.added
        : state === "failed"
          ? he.meals.failed
          : he.recipe.addToMeal}
    </button>
  );
}
