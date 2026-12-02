"use client";

import { useState } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { he } from "@/i18n/he";
import {
  clearDefault,
  createVersion,
  deleteVersion,
  makeDefault,
  proposeVersion,
  saveVersion,
  withdrawProposal,
} from "@/lib/data/versions";
import type { RecipeVersion, VersionIngredient, VersionStep } from "@/lib/recipes/versions";

const t = he.recipe.versions;
const pill =
  "press flex h-11 items-center rounded-full px-4 text-sm font-semibold ring-1 ring-rule";
const field = "w-full rounded-xl bg-white px-3 py-2 text-base ring-1 ring-rule";

/**
 * "הגרסה שלי": pick the recipe or one of your versions, make a copy, edit
 * it line by line (each edit is saved when you leave the field), set the
 * one that opens by default. Versions are private to their author.
 */
export function VersionPanel({
  recipeId,
  versions,
  selectedId,
  onSelect,
  onChange,
  canPropose = false,
}: {
  recipeId: string;
  versions: RecipeVersion[];
  /** The version shown; null is the recipe itself. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (versions: RecipeVersion[]) => void;
  /** A contributor can send a version to the owner of the book. */
  canPropose?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(false);
  const selected = versions.find((v) => v.id === selectedId) ?? null;

  async function run(action: () => Promise<void>) {
    setError(false);
    try {
      await action();
    } catch {
      setError(true);
    }
  }

  const replace = (v: RecipeVersion) => onChange(versions.map((x) => (x.id === v.id ? v : x)));

  return (
    <section aria-label={t.label} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={selected === null}
          onClick={() => {
            setEditing(false);
            onSelect(null);
          }}
          className={`${pill} ${selected === null ? "bg-accent text-white" : "bg-white"}`}
        >
          {t.original}
        </button>
        {versions.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={v.id === selectedId}
            onClick={() => {
              setEditing(false);
              onSelect(v.id);
            }}
            className={`${pill} ${v.id === selectedId ? "bg-accent text-white" : "bg-white"}`}
          >
            {v.name}
            {v.isDefault && <span className="sr-only"> ({t.isDefault})</span>}
          </button>
        ))}
        <button
          type="button"
          onClick={() =>
            run(async () => {
              const made = await createVersion(
                recipeId,
                versions.length === 0 ? t.defaultName : t.numbered(versions.length + 1),
              );
              onChange([...versions, made]);
              onSelect(made.id);
              setEditing(true);
            })
          }
          className={`${pill} bg-white text-accent`}
        >
          {t.make}
        </button>
      </div>

      {selected && (
        <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-rule">
          {selected.sourceCredit && (
            <p className="text-sm text-muted">{t.credit(selected.sourceCredit)}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditing((e) => !e)}
              className={`${pill} bg-white`}
            >
              {editing ? t.done : t.edit}
            </button>
            <button
              type="button"
              onClick={() =>
                run(async () => {
                  if (selected.isDefault) await clearDefault(selected.id);
                  else await makeDefault(selected.id);
                  onChange(
                    versions.map((v) => ({
                      ...v,
                      isDefault: !selected.isDefault && v.id === selected.id,
                    })),
                  );
                })
              }
              className={`${pill} bg-white`}
            >
              {selected.isDefault ? t.clearDefault : t.makeDefault}
            </button>
            <ConfirmButton
              label={t.remove}
              confirm={t.removeConfirm}
              className={`${pill} bg-white text-red-700`}
              onConfirm={() =>
                run(async () => {
                  await deleteVersion(selected.id);
                  onChange(versions.filter((v) => v.id !== selected.id));
                  onSelect(null);
                  setEditing(false);
                })
              }
            />
          </div>
          {canPropose && (
            <div className="flex flex-col gap-2 text-sm">
              {selected.proposedAt && !selected.decision && (
                <>
                  <p>{t.proposed}</p>
                  <button
                    type="button"
                    onClick={() =>
                      run(async () => {
                        await withdrawProposal(selected.id);
                        replace({ ...selected, proposedAt: null });
                      })
                    }
                    className={`${pill} w-fit bg-white`}
                  >
                    {t.withdraw}
                  </button>
                </>
              )}
              {selected.decision === "accepted" && <p className="font-medium">{t.accepted}</p>}
              {selected.decision === "declined" && (
                <p className="font-medium text-red-700">{t.declined(selected.decisionNote)}</p>
              )}
              {(!selected.proposedAt || selected.decision === "declined") && (
                <button
                  type="button"
                  onClick={() =>
                    run(async () => {
                      await proposeVersion(selected.id);
                      replace({
                        ...selected,
                        proposedAt: new Date().toISOString(),
                        decision: null,
                        decisionNote: null,
                      });
                    })
                  }
                  className={`${pill} w-fit bg-white text-accent`}
                >
                  {selected.decision === "declined" ? t.sendAgain : t.propose}
                </button>
              )}
            </div>
          )}
          {editing && (
            <Editor
              version={selected}
              onSave={(patch) =>
                run(async () => {
                  await saveVersion(selected.id, patch);
                  replace({ ...selected, ...patch });
                })
              }
            />
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t.failed}
        </p>
      )}
    </section>
  );
}

/** Line-by-line editing: a line saves when its field loses focus, or on add/remove. */
function Editor({
  version,
  onSave,
}: {
  version: RecipeVersion;
  onSave: (patch: {
    name?: string;
    ingredients?: VersionIngredient[];
    steps?: VersionStep[];
  }) => void;
}) {
  const setIngredient = (id: string, text: string) =>
    onSave({
      ingredients: version.ingredients.map((i) =>
        i.id === id
          ? // Free text no longer matches the stored amount, so the shopping list reads the text.
            {
              ...i,
              display_text: text,
              ...(text === i.display_text ? {} : { quantity: null, unit: null }),
            }
          : i,
      ),
    });
  const setStep = (id: string, text: string) =>
    onSave({ steps: version.steps.map((s) => (s.id === id ? { ...s, text } : s)) });

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t.name}
        <input
          key={version.id}
          defaultValue={version.name}
          maxLength={80}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name && name !== version.name) onSave({ name });
          }}
          className={field}
        />
      </label>

      <ul className="flex flex-col gap-2">
        {version.ingredients.map((i, n) => (
          <li key={i.id} className="flex items-center gap-2">
            <input
              aria-label={t.ingredientLine(n + 1)}
              defaultValue={i.display_text}
              maxLength={500}
              onBlur={(e) => {
                const text = e.target.value.trim();
                if (text && text !== i.display_text) setIngredient(i.id, text);
              }}
              className={field}
            />
            <button
              type="button"
              aria-label={`${t.removeLine}: ${i.display_text}`}
              onClick={() =>
                onSave({ ingredients: version.ingredients.filter((x) => x.id !== i.id) })
              }
              className="press flex size-11 shrink-0 items-center justify-center rounded-full ring-1 ring-rule"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() =>
          onSave({
            ingredients: [
              ...version.ingredients,
              {
                id: crypto.randomUUID(),
                display_text: "—",
                quantity: null,
                unit: null,
                canonical_name: null,
                section: "other",
                optional: false,
              },
            ],
          })
        }
        className={`${pill} w-fit bg-white text-accent`}
      >
        {t.addIngredient}
      </button>

      <ol className="flex flex-col gap-2">
        {version.steps.map((s, n) => (
          <li key={s.id} className="flex items-start gap-2">
            <textarea
              aria-label={t.stepLine(n + 1)}
              defaultValue={s.text}
              rows={3}
              maxLength={2000}
              onBlur={(e) => {
                const text = e.target.value.trim();
                if (text && text !== s.text) setStep(s.id, text);
              }}
              className={field}
            />
            <button
              type="button"
              aria-label={`${t.removeLine}: ${t.stepLine(n + 1)}`}
              onClick={() => onSave({ steps: version.steps.filter((x) => x.id !== s.id) })}
              className="press flex size-11 shrink-0 items-center justify-center rounded-full ring-1 ring-rule"
            >
              ×
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() =>
          onSave({ steps: [...version.steps, { id: crypto.randomUUID(), text: "—" }] })
        }
        className={`${pill} w-fit bg-white text-accent`}
      >
        {t.addStep}
      </button>
    </div>
  );
}
