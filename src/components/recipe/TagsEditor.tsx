"use client";

import { useEffect, useState, type FormEvent } from "react";
import { he } from "@/i18n/he";
import { getCurrentBook } from "@/lib/data/book";
import { saveTags } from "@/lib/data/tags";
import { addTags, MAX_TAG_LENGTH, MAX_TAGS } from "@/lib/recipes/tags";

const t = he.recipe.tags;

/**
 * Free tags on a recipe, for the book's owner: chips with a remove button
 * and a field to add more (commas add several). Each change saves at once.
 * Others see the tags as chips in the header and don't get this editor.
 */
export function TagsEditor({
  recipeId,
  bookId,
  initial,
  onChange,
}: {
  recipeId: string;
  bookId: string;
  initial: string[];
  onChange: (tags: string[]) => void;
}) {
  const [owner, setOwner] = useState(false);
  const [tags, setTags] = useState(initial);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(false);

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

  async function change(next: string[]) {
    const before = tags;
    setTags(next);
    onChange(next);
    setError(false);
    try {
      await saveTags(recipeId, next);
    } catch {
      setTags(before);
      onChange(before);
      setError(true);
    }
  }

  function add(e: FormEvent) {
    e.preventDefault();
    const next = addTags(tags, draft);
    setDraft("");
    if (next.length !== tags.length) void change(next);
  }

  return (
    <section aria-label={t.label} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">{t.label}</h2>
      <ul className="flex flex-wrap gap-2">
        {tags.map((tag) => (
          <li
            key={tag}
            className="inline-flex items-center rounded-full bg-accent/10 ps-3 text-sm font-medium text-accent"
          >
            {tag}
            <button
              type="button"
              aria-label={t.remove(tag)}
              onClick={() => change(tags.filter((x) => x !== tag))}
              className="press flex size-9 items-center justify-center"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {tags.length < MAX_TAGS && (
        <form onSubmit={add} className="flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={MAX_TAG_LENGTH * 4}
            placeholder={t.placeholder}
            aria-label={t.add}
            className="h-11 min-w-0 flex-1 rounded-xl bg-white px-3 text-base ring-1 ring-rule"
          />
          <button
            disabled={!draft.trim()}
            className="press h-11 rounded-full bg-white px-4 text-sm font-semibold text-accent ring-1 ring-rule disabled:opacity-50"
          >
            {t.addButton}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t.failed}
        </p>
      )}
    </section>
  );
}
