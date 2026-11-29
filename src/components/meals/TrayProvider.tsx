"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useAccess, useSession } from "@/components/auth/AuthProvider";
import { getCurrentBook } from "@/lib/data/book";
import { addToTray, getTray } from "@/lib/data/meals";
import { isDemo } from "@/lib/demo";
import { mealLabel } from "@/lib/meals/format";

type Tray = {
  /** The book's tray (its active meal), once it has one. */
  id: string | null;
  count: number;
  /** "יום שישי 27/11/2026" */
  label: string;
  /** Whether a recipe is already in the active meal. */
  has: (recipeId: string) => boolean;
  /** The book whose tray this is: the one chosen on this device. */
  bookId: string | null;
  /** Owners and contributors plan meals; viewers only look. */
  canPlan: boolean;
  add: (recipeId: string) => Promise<void>;
  refresh: () => void;
};

const TrayContext = createContext<Tray>({
  id: null,
  count: 0,
  label: "",
  has: () => false,
  bookId: null,
  canPlan: false,
  add: async () => {},
  refresh: () => {},
});

/** The meal tray (PRD §8.1). It lives on the server: same on every device. */
export function useTray() {
  return useContext(TrayContext);
}

export function TrayProvider({ children }: { children: ReactNode }) {
  const access = useAccess();
  const approved = access?.status === "approved";
  const userId = useSession()?.user.id ?? null;
  // Each is kept with whose it is: after signing out and in as someone
  // else, the previous person's book and tray are never shown.
  const [loadedBook, setBook] = useState<{ for: string; id: string; canPlan: boolean } | null>(
    null,
  );
  const book = approved && loadedBook?.for === userId ? loadedBook : null;
  const [loadedTray, setTray] = useState<{
    for: string;
    id: string | null;
    count: number;
    label: string;
    recipeIds: Set<string>;
  } | null>(null);
  const tray =
    book && loadedTray?.for === book.id
      ? loadedTray
      : { id: null, count: 0, label: "", recipeIds: new Set<string>() };
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (isDemo || !approved || !userId) return;
    let live = true;
    getCurrentBook().then(
      (b) => live && b && setBook({ for: userId, id: b.id, canPlan: b.role !== "viewer" }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [approved, userId]);

  useEffect(() => {
    if (!book) return;
    const bookId = book.id;
    let live = true;
    getTray(bookId).then(
      (t) =>
        live &&
        setTray(
          t
            ? {
                for: bookId,
                id: t.id,
                count: t.count,
                label: mealLabel(t.title, t.date),
                recipeIds: new Set(t.recipeIds),
              }
            : { for: bookId, id: null, count: 0, label: "", recipeIds: new Set() },
        ),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [book, tick]);

  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const add = useCallback(
    async (recipeId: string) => {
      await addToTray(recipeId);
      refresh();
    },
    [refresh],
  );

  return (
    <TrayContext.Provider
      value={{
        id: tray.id,
        count: tray.count,
        label: tray.label,
        has: (recipeId: string) => tray.recipeIds.has(recipeId),
        bookId: book?.id ?? null,
        canPlan: !!book?.canPlan,
        add,
        refresh,
      }}
    >
      {children}
    </TrayContext.Provider>
  );
}
