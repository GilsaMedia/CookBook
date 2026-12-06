"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AddToMealButton } from "@/components/meals/AddToMealButton";
import { RecipeImage } from "@/components/recipe/RecipeImage";
import { PhotoEditor } from "@/components/recipe/PhotoEditor";
import { MarksPanel } from "@/components/recipe/MarksPanel";
import { VersionPanel } from "@/components/recipe/VersionPanel";
import { ServingsStepper } from "@/components/recipe/ServingsStepper";
import { TagsEditor } from "@/components/recipe/TagsEditor";
import { WarningChip } from "@/components/recipe/WarningChip";
import { he } from "@/i18n/he";
import { getCurrentBook } from "@/lib/data/book";
import { isDemo, withBase } from "@/lib/demo";
import { formatMinutes, hostOf } from "@/lib/recipes/format";
import { scaleFactor, scaleText } from "@/lib/recipes/scale";
import { whatsappLink } from "@/lib/share";
import type { RecipeDetail } from "@/lib/recipes/types";
import { applyVersion, pickVersion, type RecipeVersion } from "@/lib/recipes/versions";

const chip = "inline-flex items-center rounded-full bg-white px-3 py-1 text-sm ring-1 ring-rule";
const tagChip =
  "inline-flex items-center rounded-full bg-accent/10 px-3 py-1 text-sm font-medium text-accent";

/** Recipe page (screen 2): the view, given a loaded recipe. */
export function RecipeView({
  recipe: base,
  initialVersions = [],
}: {
  recipe: RecipeDetail;
  /** The signed-in person's own versions of this recipe. */
  initialVersions?: RecipeVersion[];
}) {
  const [versions, setVersions] = useState(initialVersions);
  const [tags, setTags] = useState(base.tags);
  // After the owner changes the photo, show the new one (and drop the old credit).
  const [photo, setPhoto] = useState<{ url: string | null } | null>(null);
  const [photoSaved, setPhotoSaved] = useState(false);
  // A contributor of this recipe's book can send a version to its owner.
  const [canPropose, setCanPropose] = useState(false);
  useEffect(() => {
    if (isDemo || !base.bookId) return;
    let live = true;
    getCurrentBook().then(
      (b) => live && setCanPropose(!!b && b.id === base.bookId && b.role === "contributor"),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [base.bookId]);
  // Opens on the person's default version, if they set one.
  const [versionId, setVersionId] = useState<string | null>(
    () => pickVersion(initialVersions, null)?.id ?? null,
  );
  const recipe = applyVersion(base, versions.find((v) => v.id === versionId) ?? null);
  const imageUrl = photo ? photo.url : recipe.imageUrl;
  const imageCredit = photoSaved ? null : recipe.imageCredit;
  const original = recipe.servings ? Math.round(recipe.servings) : null;
  const [chosen, setChosen] = useState<number | null>(original);
  const factor = scaleFactor(original, chosen);
  const chips = [
    recipe.categoryName,
    recipe.dishRole ? he.dishRole[recipe.dishRole] : null,
    recipe.cuisine,
    recipe.totalMinutes ? formatMinutes(recipe.totalMinutes) : null,
  ].filter((c): c is string => Boolean(c));

  return (
    <article className="flex flex-col gap-5">
      {base.offlineSavedAt && (
        <p
          role="status"
          className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 print:hidden"
        >
          {he.offline.banner(
            new Date(base.offlineSavedAt).toLocaleString("he-IL", {
              day: "numeric",
              month: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }),
          )}
        </p>
      )}
      <Link
        href="/"
        className="press -my-2 flex h-11 w-fit items-center gap-1 text-sm font-medium text-muted print:hidden"
      >
        <svg
          aria-hidden="true"
          className="size-5 rtl:-scale-x-100"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m15 18-6-6 6-6" />
        </svg>
        {he.recipe.back}
      </Link>

      <figure className="flex flex-col gap-1">
        <RecipeImage
          id={recipe.id}
          url={imageUrl}
          className="-mx-4 aspect-[4/3] max-h-[50vh] w-[calc(100%_+_2rem)] max-w-none md:mx-0 md:aspect-[16/9] md:w-full md:rounded-3xl"
        />
        {imageCredit && (
          <figcaption className="text-xs text-muted">
            <a
              href={imageCredit.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-2 hover:underline"
            >
              {he.recipe.photoCredit(imageCredit.author, imageCredit.license)}
            </a>
          </figcaption>
        )}
      </figure>

      <header className="flex flex-col gap-3">
        <h1 className="text-3xl leading-tight font-bold">{recipe.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((c) => (
            <span key={c} className={chip}>
              {c}
            </span>
          ))}
          {tags.map((t) => (
            <span key={t} className={tagChip}>
              {t}
            </span>
          ))}
          {recipe.diets.map((d) => (
            <span key={d} className={chip} title={he.diet.note}>
              {he.diet[d]}
            </span>
          ))}
          <WarningChip names={recipe.warnings} />
        </div>
        {recipe.sourceUrl && (
          <p className="text-sm text-muted">
            {he.recipe.sourcePrefix}{" "}
            <a
              href={recipe.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent underline underline-offset-4"
            >
              {recipe.sourceName ?? hostOf(recipe.sourceUrl)}
              <span aria-hidden="true"> ↗</span>
              <span className="sr-only"> {he.recipe.opensInNewTab}</span>
            </a>
          </p>
        )}
        {recipe.sourceUrl && recipe.sourceOk === false && recipe.sourceCheckedAt && (
          <p role="note" className="text-sm font-medium text-amber-800">
            {he.links.brokenNote(
              new Date(recipe.sourceCheckedAt).toLocaleDateString("he-IL", {
                day: "numeric",
                month: "numeric",
                year: "numeric",
              }),
            )}
          </p>
        )}
        {!recipe.sourceUrl && recipe.sourceName && (
          <p className="text-sm text-muted">
            {he.recipe.sourcePrefix} {recipe.sourceName}
          </p>
        )}
      </header>

      <div className="-my-2 flex flex-wrap items-center gap-4 print:hidden">
        {!isDemo && (
          <Link
            href={`/share?recipe=${recipe.id}`}
            className="press flex h-11 w-fit items-center text-sm font-semibold text-accent"
          >
            {he.recipe.share}
          </Link>
        )}
        {!isDemo && (
          <a
            href={whatsappLink(
              `${recipe.title}\n${new URL(withBase(`/recipe?id=${recipe.id}`), window.location.origin)}`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="press flex h-11 items-center text-sm font-semibold text-accent"
          >
            {he.recipe.whatsapp}
            <span className="sr-only"> {he.recipe.opensInNewTab}</span>
          </a>
        )}
        <button
          type="button"
          onClick={() => window.print()}
          className="press flex h-11 items-center gap-1 text-sm font-semibold text-accent"
        >
          <span aria-hidden="true">🖨️</span> {he.recipe.print}
        </button>
      </div>

      {!isDemo && (
        <div className="print:hidden">
          <VersionPanel
            recipeId={recipe.id}
            versions={versions}
            selectedId={versionId}
            onSelect={setVersionId}
            onChange={setVersions}
            canPropose={canPropose}
          />
        </div>
      )}

      {!isDemo && (
        <div className="print:hidden">
          <MarksPanel recipeId={recipe.id} />
        </div>
      )}
      {!isDemo && recipe.bookId && (
        <div className="print:hidden">
          <PhotoEditor
            recipeId={recipe.id}
            bookId={recipe.bookId}
            hasPhoto={!!imageUrl}
            onChange={(url) => {
              setPhoto({ url });
              setPhotoSaved(true);
            }}
          />
          <TagsEditor
            recipeId={recipe.id}
            bookId={recipe.bookId}
            initial={base.tags}
            onChange={setTags}
          />
        </div>
      )}

      <div className="flex gap-3 print:hidden">
        <AddToMealButton recipeId={recipe.id} bookId={recipe.bookId ?? null} />
        <Link
          href={`/cook?id=${recipe.id}${chosen && chosen !== original ? `&servings=${chosen}` : ""}&version=${versionId ?? "original"}`}
          className="press flex h-12 flex-1 items-center justify-center rounded-full bg-white px-5 text-base font-semibold text-accent ring-1 ring-rule"
        >
          {he.recipe.cookMode}
        </Link>
      </div>

      <div className="grid gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section aria-labelledby="ingredients" className="flex flex-col gap-3">
          <h2 id="ingredients" className="text-xl font-bold">
            {he.recipe.ingredients}
          </h2>
          {original && chosen && (
            <ServingsStepper value={chosen} original={original} onChange={setChosen} />
          )}
          <ul className="flex flex-col divide-y divide-rule rounded-2xl bg-white ring-1 ring-rule">
            {recipe.ingredients.map((i) => (
              <li key={i.id} className="flex items-baseline gap-2 px-4 py-3 text-base">
                <span className="flex-1">{scaleText(i.displayText, factor)}</span>
                {i.optional && <span className="text-xs text-muted">{he.recipe.optional}</span>}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="steps" className="flex flex-col gap-3">
          <h2 id="steps" className="text-xl font-bold">
            {he.recipe.steps}
          </h2>
          <ol className="flex flex-col gap-4">
            {recipe.steps.map((s, index) => (
              <li key={s.id} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/10 text-sm font-bold text-accent"
                >
                  {index + 1}
                </span>
                <p className="pt-1 text-base leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </article>
  );
}
