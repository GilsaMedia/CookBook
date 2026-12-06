import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { signIn } from "./helpers";

// A 1×1 PNG: small, but a real image the browser can decode and re-encode.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("the owner removes a recipe photo and adds another", async ({ page }) => {
  const email = await signIn(page);
  execFileSync("node", ["scripts/seed-sample-book.mjs", email], { stdio: "inherit" });
  await page.goto("/");
  await page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("link", { name: /סלט גזר מרוקאי/ })
    .click();

  const section = page.getByRole("region", { name: "תמונה" });
  await expect(section.getByRole("button", { name: "החלפת תמונה" })).toBeVisible();

  await section.getByRole("button", { name: "הסרת התמונה" }).click();
  await expect(section.getByRole("button", { name: "הוספת תמונה" })).toBeVisible();
  await expect(page.locator("figure img")).toHaveCount(0);
  await page.reload();
  await expect(section.getByRole("button", { name: "הוספת תמונה" })).toBeVisible();

  await section.getByLabel("בחירת תמונה").setInputFiles({
    name: "plate.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(section.getByRole("button", { name: "החלפת תמונה" })).toBeVisible();
  await expect(page.locator("figure img")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("figure img")).toHaveCount(1);
});
