import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { admin, signIn, userId } from "./helpers";

/** Signs in a fresh user and fills their book with the 8 sample recipes. */
async function signInWithSampleBook(page: Parameters<typeof signIn>[0]) {
  const email = await signIn(page);
  // The seed script is plain ESM; run it rather than importing it into Playwright.
  execFileSync("node", ["scripts/seed-sample-book.mjs", email], { stdio: "inherit" });
  await page.goto("/");
}

test("library → filter a category → recipe page with a safe source link", async ({ page }) => {
  await signInWithSampleBook(page);
  const cards = page.getByRole("list", { name: "מתכונים" }).getByRole("listitem");
  await expect(cards).toHaveCount(8);

  // Tapping a chip filters; tapping it again clears.
  const salads = page.getByRole("button", { name: /^סלטים/ });
  await salads.click();
  await expect(salads).toHaveAttribute("aria-pressed", "true");
  await expect(cards).toHaveCount(1);
  await salads.click();
  await expect(cards).toHaveCount(8);
  await salads.click();

  await page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("link", { name: /סלט גזר מרוקאי/ })
    .click();
  await expect(page).toHaveURL(/\/recipe\?id=[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("סלט גזר מרוקאי");
  const source = page.getByRole("link", { name: /מתכון לדוגמה/ });
  await expect(source).toHaveAttribute("target", "_blank");
  await expect(source).toHaveAttribute("rel", /noopener/);
  await expect(page.getByRole("heading", { name: "מצרכים" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "אופן ההכנה" })).toBeVisible();
});

test("searching the plural finds the singular ingredient", async ({ page }) => {
  await signInWithSampleBook(page);
  await page.getByRole("searchbox").fill("גזרים");
  const titles = page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("listitem")
    .getByRole("heading");
  await expect(titles).toHaveText(["מרק עדשים כתומות", "סלט גזר מרוקאי"]);
});

test("excluded ingredients show a warning, and nothing scrolls sideways at 360px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signInWithSampleBook(page);
  await expect(page.getByText("מכיל הל")).toBeVisible();

  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBe(0);
  await page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("link", { name: /עוגת תפוזים/ })
    .click();
  await expect(page.getByText("מכיל הל")).toBeVisible();
  expect(await overflow()).toBe(0);
});

test("a big book: every recipe's ingredients count, past the first 1,000", async ({ page }) => {
  test.setTimeout(90_000);
  const email = await signIn(page);
  const db = admin();
  const { data: book } = await db
    .from("book_members")
    .select("book_id")
    .eq("user_id", await userId(email))
    .eq("role", "owner")
    .single();
  const bookId = book!.book_id;
  await db
    .from("preferences")
    .insert({ book_id: bookId, scope: "global", excluded_ingredients: ["הל"] });
  // 150 recipes × 10 ingredients: 1,500 rows, each recipe with cardamom.
  const { data: recipes } = await db
    .from("recipes")
    .insert(
      Array.from({ length: 150 }, (_, i) => ({
        book_id: bookId,
        title: `עוגה ${i + 1}`,
        status: "approved",
        tags: [],
      })),
    )
    .select("id");
  const rows = recipes!.flatMap((r) =>
    Array.from({ length: 10 }, (_, position) => ({
      recipe_id: r.id,
      book_id: bookId,
      position,
      display_text: position === 9 ? "קורט הל" : `מצרך ${position}`,
      canonical_name: position === 9 ? "הל" : `מצרך ${position}`,
    })),
  );
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("ingredients").insert(rows.slice(i, i + 500));
    expect(error).toBeNull();
  }

  await page.goto("/");
  const grid = page.getByRole("list", { name: "מתכונים" });
  await expect(grid.getByRole("listitem")).toHaveCount(150);
  await expect(grid.getByText("מכיל הל")).toHaveCount(150);
});

test("the servings stepper scales the ingredients and carries into cook mode", async ({ page }) => {
  await signInWithSampleBook(page);
  await page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("link", { name: /מרק עדשים/ })
    .click();
  await expect(page.getByText("2 כוסות עדשים כתומות, שטופות")).toBeVisible();

  await page.getByRole("button", { name: "יותר מנות" }).click();
  await expect(page.getByText(/^המתכון המקורי:/)).toBeVisible();
  const doubled = page.getByRole("button", { name: "פחות מנות" });
  await expect(doubled).toBeEnabled();

  // Scaled text replaces the original line; a line with no amount stays.
  await expect(page.getByText("2 כוסות עדשים כתומות, שטופות")).toHaveCount(0);

  // Cook mode opens at the chosen servings.
  await page.getByRole("link", { name: "מצב בישול" }).click();
  await expect(page).toHaveURL(/servings=\d+/);
  await expect(page.getByRole("group", { name: "מספר מנות" })).toBeVisible();
});

test("my version: copy, edit a line, make it the default, and cook mode follows", async ({
  page,
}) => {
  await signInWithSampleBook(page);
  await page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("link", { name: /מרק עדשים/ })
    .click();
  await expect(page.getByText("1 כפית כמון")).toBeVisible();

  await page.getByRole("button", { name: "הגרסה שלי +" }).click();
  await expect(page.getByRole("button", { name: "הגרסה שלי", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const line = page.getByRole("textbox", { name: "מצרך 5" });
  await expect(line).toHaveValue("1 כפית כמון");
  await line.fill("2 כפיות כמון");
  await line.blur();
  await page.getByRole("button", { name: "לפתוח תמיד בגרסה הזו" }).click();
  await page.getByRole("button", { name: "סיום" }).click();
  await expect(page.getByText("2 כפיות כמון")).toBeVisible();

  // The next visit opens on the default; the recipe itself is one tap away.
  await page.reload();
  await expect(page.getByText("2 כפיות כמון")).toBeVisible();
  await page.getByRole("button", { name: "המתכון המקורי" }).click();
  await expect(page.getByText("1 כפית כמון")).toBeVisible();

  // Cook mode follows the version shown on the page.
  // It's the default now, so its name carries "נפתחת תמיד" for screen readers.
  await page.getByRole("button", { name: /^הגרסה שלי \(נפתחת תמיד\)$/ }).click();
  await page.getByRole("link", { name: "מצב בישול" }).click();
  await expect(page.getByText("2 כפיות כמון").first()).toBeVisible();
});

test("heart a recipe, note that it worked, and find it under מועדפים", async ({ page }) => {
  await signInWithSampleBook(page);
  await page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("link", { name: /מרק עדשים/ })
    .click();
  await expect(page.getByText("עוד לא בושל")).toBeVisible();
  await page.getByRole("button", { name: "מועדף" }).click();
  await page.getByRole("button", { name: "עבד", exact: true }).click();
  const note = page.getByRole("textbox", { name: "הערה" });
  await note.fill("פחות מלח");
  // The note saves when the field loses focus: wait for it before reloading.
  await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes("recipe_marks") && r.request().method() !== "GET" && r.ok(),
    ),
    note.blur(),
  ]);

  await page.reload();
  await expect(page.getByRole("button", { name: "הסרה מהמועדפים" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("textbox", { name: "הערה" })).toHaveValue("פחות מלח");

  // Cook it through to the last step and count it.
  await page.getByRole("link", { name: "מצב בישול" }).click();
  const header = page.getByRole("heading", { level: 1 });
  await expect(header).toHaveText(/^שלב 1 מתוך \d+/);
  const total = Number((await header.innerText()).match(/מתוך (\d+)/)![1]);
  for (let step = 2; step <= total; step++) {
    await page.getByRole("button", { name: "השלב הבא" }).click();
    await expect(header).toHaveText(new RegExp(`^שלב ${step} מתוך`));
  }
  await page.getByRole("button", { name: "בישלתי ✓" }).click();
  await expect(page).toHaveURL(/\/recipe\?id=/);
  await expect(page.getByText("בושל פעם אחת")).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: /^מועדפים/ }).click();
  await expect(page.getByRole("list", { name: "מתכונים" }).getByRole("listitem")).toHaveCount(1);
});

test("what can I make with…: recipes that use everything typed", async ({ page }) => {
  await signInWithSampleBook(page);
  await page.getByRole("button", { name: "מה אפשר להכין?" }).click();
  await page.getByLabel(/מה יש לך בבית/).fill("עדשים, גזר");
  const found = page.getByRole("list", { name: "מתכונים שמתאימים" });
  await expect(found.getByRole("link", { name: "מרק עדשים כתומות" })).toBeVisible();
  // Ingredients that no recipe combines find nothing.
  await page.getByLabel(/מה יש לך בבית/).fill("עדשים, שוקולד");
  await expect(page.getByText("אין בספר מתכון שמשתמש בכל אלה.")).toBeVisible();
});

test("the owner tags a recipe and finds it by the tag in the library", async ({ page }) => {
  await signInWithSampleBook(page);
  await page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("link", { name: /מרק עדשים/ })
    .click();
  await page.getByLabel("הוספת תגית").fill("לשבת, מהיר");
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByRole("button", { name: "הסרת התגית לשבת" })).toBeVisible();

  await page.goto("/");
  const chip = page.getByRole("button", { name: /^לשבת/ });
  await chip.click();
  await expect(page.getByRole("list", { name: "מתכונים" }).getByRole("listitem")).toHaveCount(1);
});

test("the diet filters keep only recipes whose ingredients fit", async ({ page }) => {
  await signInWithSampleBook(page);
  const cards = page.getByRole("list", { name: "מתכונים" }).getByRole("listitem");
  await expect(cards).toHaveCount(8);

  await page.getByRole("button", { name: "טבעוני", exact: true }).click();
  await expect(page.getByText(/לפי המצרכים בלבד/)).toBeVisible();
  const vegan = await cards.count();
  expect(vegan).toBeGreaterThan(0);
  expect(vegan).toBeLessThan(8);
  await expect(
    page.getByRole("list", { name: "מתכונים" }).getByRole("link", { name: /מרק עדשים כתומות/ }),
  ).toBeVisible();

  // Turning it off brings everything back.
  await page.getByRole("button", { name: "טבעוני", exact: true }).click();
  await expect(cards).toHaveCount(8);
});
