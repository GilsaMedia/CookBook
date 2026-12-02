import { describe, expect, it } from "vitest";
import {
  backupFileName,
  buildBackup,
  parseBackup,
  printableHtml,
  type BackupRows,
  type PrintLabels,
} from "./export";

const base = {
  status: "approved" as const,
  source_name: null,
  source_url: null,
  servings: 4,
  prep_time: 10,
  cook_time: 30,
  active_minutes: null,
  dish_role: null,
  cuisine: null,
  uses_oven: false,
  oven_temp: null,
  uses_stovetop: true,
  make_ahead: false,
  tags: [],
  created_at: "2026-11-20T10:00:00.000Z",
};

const rows: BackupRows = {
  bookName: "הספר של אפרת",
  categories: [
    { id: "c2", name: "סלטים", position: 2 },
    { id: "c1", name: "מרקים", position: 1 },
  ],
  recipes: [
    { ...base, id: "r1", title: "סלט גזר", category_id: "c2" },
    {
      ...base,
      id: "r2",
      title: "מרק עדשים",
      category_id: "c1",
      source_url: "https://example.com/soup",
      source_name: "בלוג",
    },
    { ...base, id: "r3", title: "<b>לחם</b>", category_id: null },
  ],
  ingredients: [
    {
      recipe_id: "r2",
      position: 1,
      display_text: "בצל",
      quantity: 1,
      unit: "unit",
      canonical_name: "בצל",
      section: "produce",
      optional: false,
    },
    {
      recipe_id: "r2",
      position: 0,
      display_text: "200 גרם עדשים",
      quantity: 200,
      unit: "g",
      canonical_name: "עדשים",
      section: "dry_goods",
      optional: false,
    },
  ],
  steps: [
    { recipe_id: "r2", position: 1, text: "מבשלים" },
    { recipe_id: "r2", position: 0, text: "שוטפים" },
  ],
  images: [
    {
      recipe_id: "r2",
      position: 0,
      url: "https://x.supabase.co/storage/v1/object/sign/a.jpg?token=t",
      credit_name: null,
      credit_url: null,
    },
    { recipe_id: "r1", position: 0, url: null, credit_name: null, credit_url: null },
  ],
};

const labels: PrintLabels = {
  contents: "תוכן העניינים",
  ingredients: "מצרכים",
  steps: "אופן ההכנה",
  optional: "רשות",
  source: "מקור:",
  uncategorized: "בלי קטגוריה",
  backToContents: "חזרה לתוכן",
  exportedOn: (d) => `יוצא ב-${d}`,
};

describe("buildBackup", () => {
  const now = new Date("2026-11-29T08:00:00.000Z");
  const backup = buildBackup(rows, now);

  it("orders recipes by category, then title, and children by position", () => {
    expect(backup.recipes.map((r) => r.title)).toEqual(["מרק עדשים", "סלט גזר", "<b>לחם</b>"]);
    expect(backup.book.categories).toEqual(["מרקים", "סלטים"]);
    const soup = backup.recipes[0];
    expect(soup.category).toBe("מרקים");
    expect(soup.ingredients.map((i) => i.display_text)).toEqual(["200 גרם עדשים", "בצל"]);
    expect(soup.steps).toEqual(["שוטפים", "מבשלים"]);
    expect(soup.images).toHaveLength(1);
    // A photo whose link couldn't be signed is left out, not exported broken.
    expect(backup.recipes[1].images).toEqual([]);
    expect(backup.recipes[2].category).toBeNull();
  });

  it("says when the photo links stop working", () => {
    expect(backup.images_valid_until).toBe("2026-12-06T08:00:00.000Z");
  });

  it("reads back what it wrote, and nothing else", () => {
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
    expect(parseBackup("not json")).toBeNull();
    expect(parseBackup(JSON.stringify({ ...backup, format: "other" }))).toBeNull();
    const bad = structuredClone(backup);
    bad.recipes[0].ingredients[0].unit = "cup" as never;
    expect(parseBackup(JSON.stringify(bad))).toBeNull();
    const script = structuredClone(backup);
    script.recipes[0].source_url = "javascript:alert(1)";
    expect(parseBackup(JSON.stringify(script))).toBeNull();
  });
});

describe("printableHtml", () => {
  const html = printableHtml(buildBackup(rows), labels);

  it("opens with contents by category that link to each recipe", () => {
    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain("מרקים (1)");
    expect(html).toContain('<a href="#r0">מרק עדשים</a>');
    expect(html).toContain('<article id="r0">');
    expect(html).toContain("בלי קטגוריה (1)");
  });

  it("escapes what recipes say", () => {
    expect(html).not.toContain("<b>לחם</b>");
    expect(html).toContain("&lt;b&gt;לחם&lt;/b&gt;");
  });
});

describe("backupFileName", () => {
  it("is the book's name and the date, safe for any file system", () => {
    expect(backupFileName("הספר: של/אפרת", new Date("2026-11-29T08:00:00Z"))).toBe(
      "הספר-של-אפרת-2026-11-29.json",
    );
    expect(backupFileName("  ", new Date("2026-11-29T08:00:00Z"), "html")).toBe(
      "cookbook-2026-11-29.html",
    );
  });
});

describe("versions and marks in an export", () => {
  const withMine: BackupRows = {
    ...rows,
    versions: [
      {
        recipe_id: "r2",
        name: "הגרסה שלי",
        source_credit: "בלוג",
        is_default: true,
        ingredients: [
          {
            id: "i1",
            display_text: "בצל קטן",
            quantity: null,
            unit: null,
            canonical_name: "בצל",
            section: "produce",
            optional: false,
          },
        ],
        steps: [{ id: "s1", text: "מבשלים" }],
      },
      // A recipe that isn't in the export (not visible): dropped.
      {
        recipe_id: "gone",
        name: "x",
        source_credit: null,
        is_default: false,
        ingredients: [],
        steps: [],
      },
    ],
    marks: [
      {
        recipe_id: "r1",
        favorite: true,
        outcome: "worked",
        note: "פחות מלח",
        cooked_count: 2,
        last_cooked_at: null,
      },
    ],
  };

  it("points at recipes by their place in the sorted list", () => {
    const backup = buildBackup(withMine);
    const soup = backup.recipes.findIndex((r) => r.title === "מרק עדשים");
    const salad = backup.recipes.findIndex((r) => r.title === "סלט גזר");
    expect(backup.versions).toHaveLength(1);
    expect(backup.versions[0].recipe).toBe(soup);
    expect(backup.marks[0].recipe).toBe(salad);
  });

  it("round-trips through the file format", () => {
    const backup = parseBackup(JSON.stringify(buildBackup(withMine)));
    expect(backup?.versions[0].name).toBe("הגרסה שלי");
    expect(backup?.marks[0]).toMatchObject({ favorite: true, outcome: "worked", cooked_count: 2 });
  });

  it("still reads an older export that has neither", () => {
    const old = JSON.parse(JSON.stringify(buildBackup(rows)));
    delete old.versions;
    delete old.marks;
    const backup = parseBackup(JSON.stringify(old));
    expect(backup?.versions).toEqual([]);
    expect(backup?.marks).toEqual([]);
  });
});
