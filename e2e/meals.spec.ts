import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { signIn } from "./helpers";

test("six dishes → a Friday meal → swap one → undo a removal", async ({ page }) => {
  test.setTimeout(90_000);
  const email = await signIn(page);
  execFileSync("node", ["scripts/seed-sample-book.mjs", email], { stdio: "inherit" });
  await page.goto("/");

  // Six dishes onto the tray, from the library cards.
  const add = page.getByRole("button", { name: /^הוספה לארוחה: / });
  const inMeal = page.getByRole("button", { name: /^כבר בארוחה: / });
  await expect(add).toHaveCount(8);
  for (let i = 0; i < 6; i++) {
    await add.first().click();
    await expect(inMeal).toHaveCount(i + 1);
  }
  // A dish goes into a meal once: added ones can't be added again.
  await expect(inMeal.first()).toBeDisabled();
  await expect(add).toHaveCount(2);
  // The first dish opened the active meal, for the coming Friday.
  const pill = page.getByRole("link", { name: /^מגש: יום שישי \d{1,2}\/\d{1,2}\/\d{4} · 6$/ });
  await expect(pill).toBeVisible();

  // The tray is on the server: still there after a reload.
  await page.reload();
  await expect(pill).toBeVisible();

  await pill.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^מגש הארוחה: יום שישי \d{1,2}\/\d{1,2}\/\d{4}$/,
  );
  const dishesList = page.getByRole("list", { name: "המנות בארוחה" });
  const dishes = dishesList.getByRole("listitem");
  await expect(dishes).toHaveCount(6);

  // Swap: the library opens to pick another dish for the same place.
  // Swap is in the dish's "מצרכים" panel, with its servings.
  await page.getByRole("button", { name: "מצרכים: מרק בטטה" }).click();
  await page.getByRole("link", { name: "החלפה: מרק בטטה" }).click();
  await expect(page.getByText("בחירת מנה · במקום ״מרק בטטה״")).toBeVisible();
  await expect(page.getByRole("button", { name: /מרק עדשים כתומות/ })).toBeDisabled();
  await page.getByRole("button", { name: /שקשוקה/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^מגש הארוחה: יום שישי/);
  await expect(dishes).toHaveCount(6);
  await expect(dishes.first()).toContainText("שקשוקה");
  await expect(page.getByRole("main")).not.toContainText("מרק בטטה");

  // Remove, then undo within the 5 seconds.
  await dishesList.getByRole("button", { name: "הסרה: שקשוקה" }).click();
  await expect(dishes).toHaveCount(5);
  await expect(page.getByRole("status")).toContainText("״שקשוקה״ הוסרה");
  await page.getByRole("button", { name: "בטל" }).click();
  await expect(dishes).toHaveCount(6);
  await page.reload();
  await expect(dishes).toHaveCount(6);
  await expect(dishes.first()).toContainText("שקשוקה");

  // Who opened it, and each dish's ingredients on demand.
  await expect(page.getByText(/^נפתחה על ידי /)).toBeVisible();
  const ingredients = page.getByRole("button", { name: "מצרכים: שקשוקה" });
  await ingredients.click();
  await expect(ingredients).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "עוד מנה: שקשוקה" })).toBeVisible();

  // Each course lists the meal's dishes in it.
  const menu = page.getByRole("region", { name: "השלמת התפריט ✨" });
  await expect(menu.getByRole("link", { name: "מרק עדשים כתומות" })).toBeVisible();

  await expect(page.getByRole("link", { name: "יצירת רשימת קניות" })).toBeVisible();

  // The meal page: every dish in full.
  await page.getByRole("link", { name: "דף ארוחה" }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(6);

  // Opening another meal: it becomes the active one; this one joins the list.
  await page.goto("/meals");
  await expect(page.getByRole("heading", { name: /^ארוחה פעילה/ })).toBeVisible();
  await page.getByLabel("שם הארוחה").fill("שישי אצל סבתא");
  await page.getByRole("button", { name: "פתיחת ארוחה" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^מגש הארוחה: שישי אצל סבתא \d/);
  await page.goto("/meals");
  await expect(page.getByRole("heading", { name: "ארוחות קרובות" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^יום שישי \d.*6 מנות/ })).toBeVisible();

  // Any meal can be deleted, with one "are you sure?" tap.
  await page.getByRole("button", { name: /^מחיקת יום שישי \d/ }).click();
  await page.getByRole("button", { name: "למחוק? כן" }).click();
  await expect(page.getByRole("link", { name: /^יום שישי \d.*6 מנות/ })).toHaveCount(0);

  // The library's home shows the family's meals and the newest recipes.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "הארוחות של המשפחה" })).toBeVisible();
  await expect(page.getByRole("link", { name: /שישי אצל סבתא \d/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "נוספו לאחרונה ✨" })).toBeVisible();
});

test("the menu builder completes a meal, with reasons, and lock and swap", async ({ page }) => {
  test.setTimeout(90_000);
  const email = await signIn(page);
  execFileSync("node", ["scripts/seed-sample-book.mjs", email], { stdio: "inherit" });
  await page.goto("/");

  // One dish on the tray, then open the meal and the builder.
  await page
    .getByRole("button", { name: /^הוספה לארוחה: / })
    .first()
    .click();
  await page.getByRole("link", { name: /^מגש: / }).click();
  const dishes = page.getByRole("list", { name: "המנות בארוחה" }).getByRole("listitem");
  await expect(dishes).toHaveCount(1);

  await page.getByRole("button", { name: "בניית תפריט" }).click();
  const builder = page.getByRole("region", { name: "בונה התפריט" });
  await expect(builder).toBeVisible();
  // Every suggestion says why it fits.
  const picks = builder.getByTestId("pick");
  await expect(picks.first()).toBeVisible();
  const before = await picks.count();
  expect(before).toBeGreaterThan(0);

  // Lock the first, swap the second: the locked one stays.
  const lockedTitle = (await picks.first().getByRole("link").innerText()).trim();
  await builder.getByRole("button", { name: `נעילת ${lockedTitle}` }).click();
  if (before > 1) {
    const second = (await picks.nth(1).getByRole("link").innerText()).trim();
    await builder.getByRole("button", { name: `החלפת ${second}` }).click();
    await expect(builder.getByRole("link", { name: lockedTitle })).toBeVisible();
    await expect(builder.getByRole("link", { name: second })).toHaveCount(0);
  }

  // Add everything: the meal grows by what was suggested.
  const count = await picks.count();
  await builder.getByRole("button", { name: "הוספת הכול לארוחה" }).click();
  await expect(dishes).toHaveCount(1 + count);
});

test("two oven temperatures clash in one oven, and not once the kitchen has two", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const email = await signIn(page);
  execFileSync("node", ["scripts/seed-sample-book.mjs", email], { stdio: "inherit" });
  await page.goto("/");
  for (const title of ["סלמון בתנור עם לימון ושום", "עוגת תפוזים בחושה עם הל"]) {
    await page.getByRole("button", { name: `הוספה לארוחה: ${title}` }).click();
    await expect(page.getByRole("button", { name: `כבר בארוחה: ${title}` })).toBeVisible();
  }
  await page.getByRole("link", { name: /^מגש: / }).click();
  const clash = page.getByRole("list", { name: "המטבח שלי" });
  await expect(clash).toContainText("בטמפרטורות שונות (175°, 220°)");
  const meal = page.url();

  // The owner's kitchen: a second oven ends the clash.
  await page.goto("/book");
  await page.getByRole("button", { name: "יותר תנורים" }).click();
  await expect(page.getByRole("button", { name: "פחות תנורים" })).toBeEnabled();
  await page.goto(meal);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^מגש הארוחה/);
  await expect(clash).toHaveCount(0);
});

test("the weekly plan: plan a meal for a day and find it there", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page);
  await page.goto("/plan");
  await expect(page.getByRole("heading", { name: "תכנון שבועי" })).toBeVisible();
  const days = page.getByRole("list", { name: "ימי השבוע" });
  await expect(days.getByRole("listitem")).toHaveCount(7);

  await page.getByRole("button", { name: "תכנון ארוחה ליום שישי" }).click();
  await expect(page).toHaveURL(/\/meals\?id=/);

  await page.goto("/plan");
  const friday = days.getByRole("listitem").filter({ hasText: /^יום שישי/ });
  await expect(friday.getByRole("link", { name: /יום שישי/ })).toBeVisible();

  // Next week is empty, and "השבוע" brings you back.
  await page.getByRole("button", { name: "שבוע הבא" }).click();
  await expect(page.getByRole("button", { name: "השבוע", exact: true })).toBeVisible();
  await expect(days.getByRole("link")).toHaveCount(0);
});
