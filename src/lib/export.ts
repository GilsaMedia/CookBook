import { z } from "zod";
import { hostOf } from "@/lib/recipes/format";

/**
 * The book's full export ("ייצוא מלא"): every recipe with its ingredients,
 * steps and photos, in one JSON file that restores into any book. Field
 * names follow the database's columns. Photo links are signed and work for
 * 7 days; after that a restore brings back everything but the photos.
 */
export const BACKUP_FORMAT = "family-cookbook";
export const BACKUP_VERSION = 1;
/** How long the photo links in an export work. */
export const IMAGE_LINK_SECONDS = 7 * 24 * 60 * 60;

const section = z.enum([
  "produce",
  "bakery",
  "dairy_eggs",
  "meat_fish",
  "frozen",
  "canned_sauces",
  "dry_goods",
  "baking",
  "spices_oils",
  "nuts_dried_fruit",
  "drinks",
  "other",
]);
const dishRole = z.enum(["main", "side", "salad", "soup", "dessert", "pastry", "spread", "drink"]);
const text = (max: number) => z.string().max(max);
// What the database accepts as a link (recipes.source_url's check).
const link = z
  .string()
  .max(4000)
  .regex(/^https?:\/\//i);
const minutes = z.number().int().min(0).max(100_000).nullable();

const ingredient = z.object({
  display_text: text(500),
  quantity: z.number().positive().max(10_000_000).nullable(),
  unit: z.enum(["g", "ml", "unit"]).nullable(),
  canonical_name: text(200).nullable(),
  section,
  optional: z.boolean(),
});

// The exporting person's own versions and marks ("הגרסה שלי", hearts, notes):
// they belong to a person, not the book, so a restore gives them to whoever
// restores. `recipe` is the index into `recipes`.
const myVersion = z.object({
  recipe: z.number().int().min(0),
  name: z.string().trim().min(1).max(80),
  source_credit: text(300).nullable(),
  is_default: z.boolean(),
  ingredients: z
    .array(
      z.object({
        id: text(80),
        display_text: text(500),
        quantity: z.number().positive().max(10_000_000).nullable(),
        unit: z.enum(["g", "ml", "unit"]).nullable(),
        canonical_name: text(200).nullable(),
        section: text(40),
        optional: z.boolean(),
      }),
    )
    .max(200),
  steps: z.array(z.object({ id: text(80), text: text(5000) })).max(100),
});

const myMark = z.object({
  recipe: z.number().int().min(0),
  favorite: z.boolean(),
  outcome: z.enum(["worked", "didnt"]).nullable(),
  note: text(2000),
  cooked_count: z.number().int().min(0).max(1_000_000),
  last_cooked_at: text(40).nullable(),
});

const image = z.object({
  url: link,
  credit_name: text(200).nullable(),
  credit_url: link.nullable(),
});

const recipe = z.object({
  title: z.string().trim().min(1).max(200),
  category: text(120).nullable(),
  status: z.enum(["draft", "pending", "approved", "rejected"]),
  source_name: text(300).nullable(),
  source_url: link.nullable(),
  servings: z.number().positive().max(10_000).nullable(),
  prep_time: minutes,
  cook_time: minutes,
  active_minutes: minutes,
  dish_role: dishRole.nullable(),
  cuisine: text(120).nullable(),
  uses_oven: z.boolean(),
  oven_temp: z.number().int().min(50).max(300).nullable(),
  uses_stovetop: z.boolean(),
  make_ahead: z.boolean(),
  tags: z.array(text(80)).max(50),
  created_at: z
    .string()
    .max(40)
    .refine((d) => !Number.isNaN(Date.parse(d))),
  ingredients: z.array(ingredient).max(300),
  steps: z.array(text(5000)).max(200),
  images: z.array(image).max(20),
});

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exported_at: z.string().max(40),
  images_valid_until: z.string().max(40),
  book: z.object({ name: text(120), categories: z.array(text(120)).max(200) }),
  recipes: z.array(recipe).max(5000),
  // Older exports have neither.
  versions: z.array(myVersion).max(5000).default([]),
  marks: z.array(myMark).max(5000).default([]),
});

export type Backup = z.infer<typeof backupSchema>;
export type BackupRecipe = Backup["recipes"][number];
export type BackupVersion = Backup["versions"][number];
export type BackupMark = Backup["marks"][number];

/** Database rows as read for an export (one book). */
export type BackupRows = {
  bookName: string;
  categories: { id: string; name: string; position: number }[];
  recipes: (Omit<BackupRecipe, "category" | "ingredients" | "steps" | "images"> & {
    id: string;
    category_id: string | null;
  })[];
  ingredients: (BackupRecipe["ingredients"][number] & { recipe_id: string; position: number })[];
  steps: { recipe_id: string; text: string; position: number }[];
  /** url: a signed link, or null when signing failed. */
  images: {
    recipe_id: string;
    position: number;
    url: string | null;
    credit_name: string | null;
    credit_url: string | null;
  }[];
  /** The exporting person's own versions and marks, by recipe id (optional). */
  versions?: (Omit<BackupVersion, "recipe"> & { recipe_id: string })[];
  marks?: (Omit<BackupMark, "recipe"> & { recipe_id: string })[];
};

const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;

/** Puts a book's rows together as an export, recipes in category then title order. */
export function buildBackup(rows: BackupRows, now = new Date()): Backup {
  const categories = [...rows.categories].sort(byPosition);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const categoryRank = new Map(categories.map((c, i) => [c.id, i]));
  const group = <T extends { recipe_id: string }>(list: T[]) => {
    const map = new Map<string, T[]>();
    for (const item of list) map.set(item.recipe_id, [...(map.get(item.recipe_id) ?? []), item]);
    return map;
  };
  const ingredients = group(rows.ingredients);
  const steps = group(rows.steps);
  const images = group(rows.images);
  const rank = (id: string | null) => (id ? (categoryRank.get(id) ?? 1e6) : 1e6);

  const recipes = [...rows.recipes]
    .sort(
      (a, b) => rank(a.category_id) - rank(b.category_id) || a.title.localeCompare(b.title, "he"),
    )
    .map(({ id, category_id, ...r }) => ({
      ...r,
      category: category_id ? (categoryName.get(category_id) ?? null) : null,
      ingredients: (ingredients.get(id) ?? [])
        .sort(byPosition)
        .map(({ display_text, quantity, unit, canonical_name, section, optional }) => ({
          display_text,
          quantity,
          unit,
          canonical_name,
          section,
          optional,
        })),
      steps: (steps.get(id) ?? []).sort(byPosition).map((s) => s.text),
      images: (images.get(id) ?? [])
        .sort(byPosition)
        .filter((i): i is typeof i & { url: string } => !!i.url)
        .map(({ url, credit_name, credit_url }) => ({ url, credit_name, credit_url })),
    }));

  // Their place in the sorted list, so a restore can find the recipe again.
  const index = new Map<string, number>();
  [...rows.recipes]
    .sort(
      (a, b) => rank(a.category_id) - rank(b.category_id) || a.title.localeCompare(b.title, "he"),
    )
    .forEach((r, i) => index.set(r.id, i));
  const versions = (rows.versions ?? []).flatMap(({ recipe_id, ...v }) =>
    index.has(recipe_id) ? [{ ...v, recipe: index.get(recipe_id)! }] : [],
  );
  const marks = (rows.marks ?? []).flatMap(({ recipe_id, ...m }) =>
    index.has(recipe_id) ? [{ ...m, recipe: index.get(recipe_id)! }] : [],
  );

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: now.toISOString(),
    images_valid_until: new Date(now.getTime() + IMAGE_LINK_SECONDS * 1000).toISOString(),
    book: { name: rows.bookName, categories: categories.map((c) => c.name) },
    recipes,
    versions,
    marks,
  };
}

/** Reads an export file; null when it isn't one (or is damaged). */
export function parseBackup(json: string): Backup | null {
  try {
    const result = backupSchema.safeParse(JSON.parse(json));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** A file name for the export: the book's name and the date. */
export function backupFileName(bookName: string, now = new Date(), ext = "json") {
  const safe = bookName.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "") || "cookbook";
  return `${safe}-${now.toISOString().slice(0, 10)}.${ext}`;
}

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

/** Hebrew labels the printable book needs (kept with the rest in he.ts). */
export type PrintLabels = {
  contents: string;
  ingredients: string;
  steps: string;
  optional: string;
  source: string;
  uncategorized: string;
  backToContents: string;
  exportedOn: (date: string) => string;
};

/**
 * The whole book as one printable HTML page (RTL), opening with a table of
 * contents by category whose entries link to each recipe. "Save as PDF"
 * from the print dialog keeps the links.
 */
export function printableHtml(backup: Backup, labels: PrintLabels): string {
  const groups = new Map<string, { recipe: BackupRecipe; index: number }[]>();
  backup.recipes.forEach((recipe, index) => {
    const name = recipe.category ?? labels.uncategorized;
    groups.set(name, [...(groups.get(name) ?? []), { recipe, index }]);
  });

  const contents = [...groups.entries()]
    .map(
      ([name, list]) =>
        `<section class="toc-group"><h3>${escape(name)} (${list.length})</h3><ol>${list
          .map(({ recipe, index }) => `<li><a href="#r${index}">${escape(recipe.title)}</a></li>`)
          .join("")}</ol></section>`,
    )
    .join("");

  const recipes = backup.recipes
    .map((r, index) => {
      const photo = r.images[0]
        ? `<img src="${escape(r.images[0].url)}" alt="" loading="lazy">`
        : "";
      const source = r.source_url
        ? `<p class="source">${escape(labels.source)} <a href="${escape(r.source_url)}">${escape(r.source_name ?? hostOf(r.source_url))}</a></p>`
        : r.source_name
          ? `<p class="source">${escape(labels.source)} ${escape(r.source_name)}</p>`
          : "";
      const ingredients = r.ingredients
        .map(
          (i) =>
            `<li>${escape(i.display_text)}${i.optional ? ` <small>(${escape(labels.optional)})</small>` : ""}</li>`,
        )
        .join("");
      const steps = r.steps.map((s) => `<li>${escape(s)}</li>`).join("");
      return `<article id="r${index}">
<h2>${escape(r.title)}</h2>${photo}${source}
${ingredients ? `<h4>${escape(labels.ingredients)}</h4><ul>${ingredients}</ul>` : ""}
${steps ? `<h4>${escape(labels.steps)}</h4><ol>${steps}</ol>` : ""}
<p class="back"><a href="#contents">${escape(labels.backToContents)}</a></p>
</article>`;
    })
    .join("\n");

  const date = new Date(backup.exported_at).toLocaleDateString("he-IL");
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(backup.book.name)}</title>
<style>
body { font-family: system-ui, -apple-system, "Arial Hebrew", Arial, sans-serif; color: #1f1b16; max-width: 48rem; margin: 0 auto; padding: 1.5rem; line-height: 1.5; }
a { color: #b4532a; }
h1 { font-size: 2.25rem; margin-block: 0 .25rem; }
.meta { color: #6b6258; margin-block-end: 2rem; }
#contents h2 { border-block-end: 2px solid #b4532a; }
.toc-group h3 { margin-block: 1rem .25rem; }
.toc-group ol { margin: 0; padding-inline-start: 1.5rem; columns: 2; }
article { break-before: page; padding-block-start: 1rem; }
article h2 { font-size: 1.75rem; margin-block-end: .25rem; }
article img { display: block; width: 100%; max-height: 18rem; object-fit: cover; border-radius: .75rem; margin-block: .5rem; }
.source { color: #6b6258; font-size: .9rem; }
.back { font-size: .85rem; }
@media print { .back { display: none; } body { padding: 0; } }
</style>
</head>
<body>
<header><h1>${escape(backup.book.name)}</h1><p class="meta">${escape(labels.exportedOn(date))}</p></header>
<nav id="contents"><h2>${escape(labels.contents)}</h2>${contents}</nav>
${recipes}
</body>
</html>`;
}
