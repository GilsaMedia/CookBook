import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { signIn } from "./helpers";

// With no signal the app's own pages come from the service worker (a manual
// check: Playwright's offline mode doesn't reach a worker's requests). What
// this test proves is the part in the app: when Supabase can't be reached, the
// library and recipes open from the copy kept on the device. So it runs with
// no worker, and cuts only the Supabase requests.
test.use({ serviceWorkers: "block" });

// The Supabase client retries a failed request for several seconds before it
// gives up, and only then does the app fall back to the device copy. (With the
// browser itself offline the fallback is immediate; this test can't toggle that.)
const LOAD = 25_000;

test("the book kept on the device opens when Supabase can't be reached", async ({ page }) => {
  test.setTimeout(120_000);
  const email = await signIn(page);
  execFileSync("node", ["scripts/seed-sample-book.mjs", email], { stdio: "inherit" });
  await page.goto("/");
  await expect(page.getByRole("list", { name: "מתכונים" }).getByRole("listitem")).toHaveCount(8);

  await page.getByRole("button", { name: "שמירה לשימוש בלי אינטרנט" }).click();
  await expect(page.getByText("נשמרו 8 מתכונים במכשיר")).toBeVisible();

  // The connection goes: every call to Supabase fails as it does with no signal.
  await page.route(/\/(rest|auth|functions|storage|realtime)\/v1\//, (route) =>
    route.abort("internetdisconnected"),
  );
  const banner = page.getByText(/אין חיבור: מוצגת הגרסה ששמורה במכשיר/);

  // The library opens from the device copy...
  await page.reload();
  await expect(banner).toBeVisible({ timeout: LOAD });
  await expect(page.getByRole("list", { name: "מתכונים" }).getByRole("listitem")).toHaveCount(8);

  // ...and so does a recipe.
  await page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("link", { name: /מרק עדשים כתומות/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("מרק עדשים כתומות", {
    timeout: LOAD,
  });
  await expect(page.getByText("2 כוסות עדשים כתומות, שטופות")).toBeVisible();
  await expect(banner).toBeVisible();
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
