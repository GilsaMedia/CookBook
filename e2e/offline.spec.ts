import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { signIn } from "./helpers";

// Playwright's offline mode doesn't reach a service worker's own requests, so
// this test runs without one and goes offline inside the page: what it proves
// is that the app falls back to the copy kept on the device. (That the service
// worker serves the app's pages with no signal is a manual check.)
test.use({ serviceWorkers: "block" });

test("the book kept on the device opens with no connection", async ({ page, context }) => {
  test.setTimeout(120_000);
  const email = await signIn(page);
  execFileSync("node", ["scripts/seed-sample-book.mjs", email], { stdio: "inherit" });
  await page.goto("/");
  await expect(page.getByRole("list", { name: "מתכונים" }).getByRole("listitem")).toHaveCount(8);

  await page.getByRole("button", { name: "שמירה לשימוש בלי אינטרנט" }).click();
  await expect(page.getByText("נשמרו 8 מתכונים במכשיר")).toBeVisible();
  // Let the app fetch the recipe page's code while there's still a connection.
  await page.waitForTimeout(1500);

  await context.setOffline(true);
  const banner = page.getByText(/אין חיבור: מוצגת הגרסה ששמורה במכשיר/);

  // A recipe opens from the copy kept earlier...
  await page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("link", { name: /מרק עדשים כתומות/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("מרק עדשים כתומות");
  await expect(page.getByText("2 כוסות עדשים כתומות, שטופות")).toBeVisible();
  await expect(banner).toBeVisible();

  // ...and so does the library, when going back to it.
  await page.getByRole("link", { name: "לספרייה" }).click();
  await expect(banner).toBeVisible();
  await expect(page.getByRole("list", { name: "מתכונים" }).getByRole("listitem")).toHaveCount(8);

  await context.setOffline(false);
});

test("the owner checks the source links and the broken one is marked", async ({ page }) => {
  test.setTimeout(90_000);
  const email = await signIn(page);
  execFileSync("node", ["scripts/seed-sample-book.mjs", email], { stdio: "inherit" });
  // CI can't reach the internet's sites: answer for the Edge Function with a fixed result.
  await page.route("**/functions/v1/check-links", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fulfill({
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
            "access-control-allow-methods": "POST, OPTIONS",
          },
        })
      : route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({ checked: 3, broken: 1, unchecked: 0, remaining: 0 }),
        }),
  );
  await page.goto("/book");
  await page.getByRole("button", { name: "בדיקת הקישורים" }).click();
  await expect(page.getByText("נבדקו 3 קישורים, ו־1 לא נפתחים")).toBeVisible();
});
