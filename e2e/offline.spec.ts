import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { signIn } from "./helpers";

// With no signal the app's own pages come from the service worker (a manual
// check: Playwright's offline mode doesn't reach a worker's requests). What
// this test proves is the part in the app: when Supabase can't be reached, the
// library and recipes open from the copy kept on the device. So it runs with
// no worker, and cuts only the Supabase requests.
test.use({ serviceWorkers: "block" });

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
  try {
    await expect(banner).toBeVisible();
  } catch (e) {
    // What the page and the device store held, to tell a test problem from an app one.
    const state = await page.evaluate(async () => {
      const keys = await new Promise<unknown>((resolve) => {
        const open = indexedDB.open("cookbook-offline");
        open.onerror = () => resolve("no db");
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("kv")) return resolve("no store");
          const tx = db.transaction("kv").objectStore("kv").getAll();
          const keysReq = db.transaction("kv").objectStore("kv").getAllKeys();
          tx.onsuccess = () =>
            (keysReq.onsuccess = () =>
              resolve(
                keysReq.result.map((k, i) => [
                  k,
                  (tx.result[i] as { userId?: string; savedAt?: string })?.userId,
                  (tx.result[i] as { savedAt?: string })?.savedAt,
                ]),
              ));
        };
      });
      const stored = Object.keys(localStorage).filter((k) => k.includes("auth-token"));
      const session = stored.length ? JSON.parse(localStorage.getItem(stored[0])!) : null;
      return {
        url: location.pathname,
        online: navigator.onLine,
        idb: keys,
        sessionUser: session?.user?.id,
        sessionExpiresIn: session?.expires_at ? session.expires_at - Date.now() / 1000 : null,
        text: document.body.innerText.slice(0, 400),
      };
    });
    console.log("OFFLINE DIAGNOSTIC", JSON.stringify(state));
    throw e;
  }
  await expect(page.getByRole("list", { name: "מתכונים" }).getByRole("listitem")).toHaveCount(8);

  // ...and so does a recipe.
  await page
    .getByRole("list", { name: "מתכונים" })
    .getByRole("link", { name: /מרק עדשים כתומות/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("מרק עדשים כתומות");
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
