import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { admin, signIn, uniqueEmail, userId } from "./helpers";

async function openSettings(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /החלפת ספר/ }).click();
  await page.getByRole("link", { name: "הגדרות הספר" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "הגדרות הספר" })).toBeVisible();
}

test("the full export restores into an empty book with every recipe, and prints with contents", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = await signIn(page);
  execFileSync("node", ["scripts/seed-sample-book.mjs", email], { stdio: "inherit" });
  await openSettings(page);
  await expect(page.getByText("רק את/ה. אפשר להזמין אנשים מדף השיתוף.")).toBeVisible();

  // The backup file.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "הורדת קובץ גיבוי" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^ספר-המתכונים-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await download.path();
  const backup = JSON.parse(readFileSync(file, "utf8"));
  expect(backup.format).toBe("family-cookbook");
  const count: number = backup.recipes.length;
  expect(count).toBe(8);
  expect(backup.recipes.every((r: { steps: string[] }) => r.steps.length > 0)).toBe(true);
  await expect(page.getByText(`יוצאו ${count} מתכונים.`)).toBeVisible();

  // The printable book: contents by category, each entry a link to its recipe.
  const [printable] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("button", { name: "ספר להדפסה" }).click(),
  ]);
  await expect(printable.getByRole("heading", { level: 1 })).toHaveText("ספר המתכונים");
  const links = printable.locator("#contents a");
  await expect(links).toHaveCount(count);
  const first = await links.first().getAttribute("href");
  await expect(printable.locator(`article${first}`)).toHaveCount(1);
  await printable.close();

  // A new, empty book; the backup goes into it.
  await page.goto("/");
  await page.getByRole("button", { name: /החלפת ספר/ }).click();
  await page.getByRole("button", { name: "+ ספר חדש" }).click();
  await page.getByLabel("שם הספר החדש").fill("ספר משוחזר");
  await page.getByRole("button", { name: "יצירה" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ספר משוחזר");
  await openSettings(page);
  await page.getByLabel("קובץ הגיבוי").setInputFiles(file);
  await expect(page.getByText(`${count} מתכונים יתווספו לספר ״ספר משוחזר״.`)).toBeVisible();
  await page.getByRole("button", { name: "שחזור" }).click();
  await expect(page.getByText(new RegExp(`^נוספו ${count} מתכונים`))).toBeVisible({
    timeout: 30_000,
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ספר משוחזר");
  await expect(page.getByRole("list", { name: "מתכונים" }).getByRole("link")).toHaveCount(count);

  // Not a backup: refused before anything is added.
  await openSettings(page);
  await page.getByLabel("קובץ הגיבוי").setInputFiles({
    name: "notes.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"hello": "world"}'),
  });
  await expect(page.getByText("הקובץ הזה לא נראה כמו גיבוי של ספר מתכונים.")).toBeVisible();
  await expect(page.getByRole("button", { name: "שחזור" })).toBeHidden();
});

test("who sees the book: each person's role and since when; taking someone out", async ({
  page,
}) => {
  const owner = await signIn(page);
  const { data: book } = await admin()
    .from("book_members")
    .select("book_id")
    .eq("user_id", await userId(owner))
    .eq("role", "owner")
    .single();

  // Someone the owner let in, as a viewer.
  const viewer = uniqueEmail("viewer");
  const { data: created } = await admin().auth.admin.createUser({
    email: viewer,
    email_confirm: true,
  });
  await admin()
    .from("book_members")
    .insert({ book_id: book!.book_id, user_id: created.user!.id, role: "viewer" });

  await openSettings(page);
  const row = page.getByRole("listitem").filter({ hasText: viewer });
  const today = new Date().toLocaleDateString("he-IL");
  await expect(row).toContainText(`צופה · בספר מ־${today}`);

  // Taking someone out asks once more, then they're out at once.
  await row.getByRole("button", { name: "הוצאה מהספר" }).click();
  await row.getByRole("button", { name: "להוציא? לחיצה נוספת" }).click();
  // New accounts are named after their email until they choose a name.
  await expect(page.getByRole("status")).toHaveText(`${viewer.split("@")[0]} כבר לא רואה את הספר.`);
  await expect(page.getByRole("listitem").filter({ hasText: viewer })).toHaveCount(0);
  const { data: membership } = await admin()
    .from("book_members")
    .select("revoked_at")
    .eq("book_id", book!.book_id)
    .eq("user_id", created.user!.id)
    .single();
  expect(membership!.revoked_at).not.toBeNull();
});
