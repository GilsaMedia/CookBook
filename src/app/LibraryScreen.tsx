"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAccess } from "@/components/auth/AuthProvider";
import { OfflineButton } from "@/components/library/OfflineButton";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { BookSwitcher } from "@/components/library/BookSwitcher";
import { HomeSections } from "@/components/library/HomeSections";
import { LibraryView, type PickMode } from "@/components/library/LibraryView";
import { useTray } from "@/components/meals/TrayProvider";
import { he } from "@/i18n/he";
import { getLibrary } from "@/lib/data";
import { getAccessRequests } from "@/lib/data/access";
import { addItem, addToTray, getMeal, recipeServings, swapItem, type Meal } from "@/lib/data/meals";
import { mealLabel } from "@/lib/meals/format";
import { incomingShares, syncSharedBooks, type IncomingShare } from "@/lib/data/sharing";
import { countSubmissions } from "@/lib/data/inbox";
import { listMarked } from "@/lib/data/marks";
import { isDemo } from "@/lib/demo";
import type { Library } from "@/lib/recipes/types";

const offlineDate = (iso: string) =>
  new Date(iso).toLocaleString("he-IL", {
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

type State = { status: "loading" } | { status: "error" } | { status: "ready"; library: Library };

/** Library (screen 1): loads the signed-in user's book. */
export function LibraryScreen() {
  const [state, setState] = useState<State>({ status: "loading" });
  const pick = usePickMode();
  const [incoming, setIncoming] = useState<IncomingShare[]>([]);
  const isAdmin = !!useAccess()?.isAdmin;
  const [waiting, setWaiting] = useState(0);
  const [submissions, setSubmissions] = useState(0);
  const [favorites, setFavorites] = useState<Set<string> | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    getAccessRequests().then(
      (r) => setWaiting(r.filter((x) => x.status === "pending").length),
      () => {},
    );
  }, [isAdmin]);

  const [synced, setSynced] = useState<{ shareId: string; senderName: string; added: number }[]>(
    [],
  );

  useEffect(() => {
    if (isDemo) return;
    incomingShares().then(setIncoming, () => {});
  }, []);

  useEffect(() => {
    let live = true;
    const load = () =>
      getLibrary().then(
        (library) => live && setState({ status: "ready", library }),
        () => live && setState({ status: "error" }),
      );
    load();
    // Books shared whole with this user: copy in what was added since.
    if (!isDemo)
      syncSharedBooks().then(
        (news) => {
          if (!live || news.length === 0) return;
          setSynced(news);
          load();
        },
        () => {},
      );
    return () => {
      live = false;
    };
  }, []);

  const library = state.status === "ready" ? state.library : null;
  const bookId = library?.bookId ?? null;

  // Owners: recipes waiting for a decision. Contributors: their own, not approved yet.
  useEffect(() => {
    if (isDemo || !bookId) return;
    let live = true;
    countSubmissions(bookId).then(
      (n) => live && setSubmissions(n),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [bookId]);

  // The person's hearts; without them (not migrated yet) the chip simply doesn't show.
  useEffect(() => {
    if (isDemo || !bookId) return;
    let live = true;
    listMarked(bookId).then(
      (m) => live && setFavorites(m.favorites),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [bookId]);

  const hero = library && (
    <div className="flex flex-col gap-2 text-center">
      {isDemo || !library.bookId ? (
        <h1 className="text-3xl leading-tight font-bold">{library.bookName ?? he.app.name}</h1>
      ) : (
        <div className="flex justify-center">
          <BookSwitcher
            currentId={library.bookId}
            currentName={library.bookName ?? he.app.name}
            isOwner={!!library.isOwner}
          />
        </div>
      )}
      {library.recipes.length > 0 && (
        <p className="text-sm opacity-90">{he.library.heroSub(library.recipes.length)}</p>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {!isDemo && (
        <div className="-mb-3 flex items-center justify-end gap-1">
          {isAdmin && (
            <Link
              href="/requests"
              className={`press flex h-11 items-center px-3 text-sm font-semibold ${
                waiting ? "text-red-700" : "text-muted"
              }`}
            >
              {waiting ? he.access.requestsCount(waiting) : he.access.requests}
            </Link>
          )}
          {submissions > 0 && (
            <Link
              href="/inbox"
              className="press flex h-11 items-center px-3 text-sm font-semibold text-accent"
            >
              {he.inbox.link(submissions)}
            </Link>
          )}
          {library?.isOwner && library.recipes.length > 0 && (
            <Link
              href="/share"
              className="press flex h-11 items-center px-3 text-sm font-semibold text-accent"
            >
              {he.library.share}
            </Link>
          )}
          <OfflineButton />
          <SignOutButton />
        </div>
      )}
      {library?.offlineSavedAt && (
        <p
          role="status"
          className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200"
        >
          {he.offline.banner(offlineDate(library.offlineSavedAt))} {he.offline.noPhotos}
        </p>
      )}
      {synced.map((n) => (
        <p
          key={n.shareId}
          role="status"
          className="rounded-2xl bg-accent/10 px-4 py-3 font-semibold"
        >
          {he.library.synced(n.senderName, n.added)}
        </p>
      ))}
      {incoming.length > 0 && (
        <Link
          href="/shared"
          className="press flex items-center justify-between gap-3 rounded-2xl bg-accent/10 px-4 py-3"
        >
          <span className="font-semibold">
            {he.library.incoming(incoming[0].senderName, incoming[0].recipeCount)}
          </span>
          <span className="shrink-0 text-sm font-semibold text-accent">
            {he.library.incomingAction}
          </span>
        </Link>
      )}
      {isDemo && (
        <p className="rounded-2xl bg-accent/10 px-4 py-3 text-sm text-ink">
          {he.library.demoNotice}
        </p>
      )}
      {state.status === "loading" && (
        <p className="py-16 text-center text-muted">{he.common.loading}</p>
      )}
      {state.status === "error" && (
        <p role="alert" className="py-16 text-center text-muted">
          {he.common.loadFailed}
        </p>
      )}
      {library && (
        <LibraryView
          library={library}
          favorites={favorites}
          pick={pick}
          hero={hero}
          home={
            library.bookId ? (
              <HomeSections bookId={library.bookId} recipes={library.recipes} />
            ) : undefined
          }
        />
      )}
    </div>
  );
}

/**
 * Choosing a dish for a meal (PRD §8.2): ?pick=<dish>&meal=<meal> swaps that
 * dish, ?add=<meal> adds one; then back to the meal.
 */
function usePickMode(): PickMode | undefined {
  const params = useSearchParams();
  const router = useRouter();
  const tray = useTray();
  const mealId = params.get("meal") ?? params.get("add");
  const itemId = params.get("pick");
  const [loaded, setLoaded] = useState<{ for: string; meal: Meal | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const meal = loaded?.for === mealId ? loaded.meal : undefined;

  useEffect(() => {
    if (!mealId) return;
    let live = true;
    getMeal(mealId).then(
      (m) => live && setLoaded({ for: mealId, meal: m }),
      () => live && setLoaded({ for: mealId, meal: null }),
    );
    return () => {
      live = false;
    };
  }, [mealId]);

  return useMemo(() => {
    if (!mealId) return undefined;
    // Still loading, or gone: the cards don't open recipes meanwhile.
    if (!meal)
      return {
        label: meal === null ? he.meals.notFound : he.common.loading,
        onCancel: () => router.push("/meals"),
        taken: new Set<string>(),
        busy: true,
        onPick: () => {},
      };
    const back = () => router.push(`/meals?id=${meal.id}`);
    const item = itemId ? meal.items.find((i) => i.id === itemId) : undefined;
    return {
      label: item
        ? he.meals.pickSwap(item.title)
        : he.meals.pickAdd(mealLabel(meal.title, meal.date) || he.meals.trayTitle),
      onCancel: back,
      // A dish goes into a meal once (the one being swapped out can stay).
      taken: new Set(meal.items.filter((i) => i.id !== itemId).map((i) => i.recipeId)),
      busy,
      error,
      onPick: async (recipe) => {
        if (busy) return;
        setBusy(true);
        setError(undefined);
        try {
          const servings = await recipeServings(recipe.id);
          if (item) await swapItem(item.id, recipe.id, servings);
          else if (meal.status === "draft") await addToTray(recipe.id);
          else await addItem(meal, recipe.id, servings);
          tray.refresh();
          back();
        } catch {
          setError(he.meals.failed);
          setBusy(false);
        }
      },
    };
  }, [mealId, meal, itemId, router, tray, busy, error]);
}
