"use client";

import { useEffect, useRef, useState } from "react";
import { he } from "@/i18n/he";
import { getCurrentBook } from "@/lib/data/book";
import { removeRecipePhotos, replaceRecipePhoto } from "@/lib/data/photos";
import { PhotoError, preparePhoto } from "@/lib/import/photo";

const t = he.recipe.photo;
const button =
  "press h-11 rounded-full bg-white px-4 text-sm font-semibold ring-1 ring-rule disabled:opacity-50";

/**
 * Change or remove a recipe's photo, for the book's owner. The picture is
 * shrunk on the device first. Others don't get these buttons.
 */
export function PhotoEditor({
  recipeId,
  bookId,
  hasPhoto,
  onChange,
}: {
  recipeId: string;
  bookId: string;
  hasPhoto: boolean;
  /** The new picture's link, or null once it's removed. */
  onChange: (url: string | null) => void;
}) {
  const [owner, setOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    getCurrentBook().then(
      (b) => live && setOwner(b?.id === bookId && b.role === "owner"),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [bookId]);

  if (!owner) return null;

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const url = await replaceRecipePhoto(bookId, recipeId, await preparePhoto(file));
      onChange(url);
    } catch (e) {
      setError(e instanceof PhotoError && e.message === "not_image" ? t.notImage : t.failed);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await removeRecipePhotos(recipeId);
      onChange(null);
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={t.label} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">{t.label}</h2>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className={`${button} text-accent`}
        >
          {hasPhoto ? t.change : t.add}
        </button>
        {hasPhoto && (
          <button
            type="button"
            disabled={busy}
            onClick={remove}
            className={`${button} text-red-700`}
          >
            {t.remove}
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={t.pick}
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      {busy && (
        <p role="status" className="text-sm text-muted">
          {t.saving}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
