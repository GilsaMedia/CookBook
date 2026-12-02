import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { admin, signIn, userId } from "./helpers";

test("a contributor's recipes wait for the owner: approve one, reject one with a note", async ({
  browser,
}) => {
  const gil = await (await browser.newContext()).newPage();
  const gilEmail = await signIn(gil);
  execFileSync("node", ["scripts/seed-sample-book.mjs", gilEmail], { stdio: "inherit" });
  const gilId = await userId(gilEmail);

  const dana = await (await browser.newContext()).newPage();
  const danaEmail = await signIn(dana);
  const danaId = await userId(danaEmail);

  // Dana joins Gil's book as a contributor and sends two recipes (arranged directly).
  const db = admin();
  const { data: owned } = await db
    .from("book_members")
    .select("book_id")
    .eq("user_id", gilId)
    .eq("role", "owner")
    .single();
  const bookId = owned!.book_id;
  await db.from("book_members").insert({ book_id: bookId, user_id: danaId, role: "contributor" });
  await db.from("recipes").insert([
    { book_id: bookId, title: "פשטידת תרד", status: "pending", created_by: danaId, tags: [] },
    { book_id: bookId, title: "קוגל תפוחי אדמה", status: "pending", created_by: danaId, tags: [] },
  ]);

  await gil.goto("/inbox");
  await expect(gil.getByRole("heading", { name: /מחכים לאישור · 2/ })).toBeVisible();

  const spinach = gil.getByRole("listitem").filter({ hasText: "פשטידת תרד" });
  await spinach.getByRole("button", { name: "אישור", exact: true }).click();
  await expect(gil.getByRole("heading", { name: /מחכים לאישור · 1/ })).toBeVisible();

  const kugel = gil.getByRole("listitem").filter({ hasText: "קוגל תפוחי אדמה" });
  await kugel.getByRole("button", { name: "דחייה", exact: true }).click();
  await gil.getByLabel(/הערה למוסיף/).fill("חסרות כמויות");
  await gil.getByRole("button", { name: "דחייה עם ההערה" }).click();
  await expect(gil.getByRole("heading", { name: /נדחו · 1/ })).toBeVisible();

  // Dana sees why it was rejected, and the approved one is in the book.
  // The book shown is the one chosen on this device.
  await dana.evaluate((id) => localStorage.setItem("cookbook.book", id), bookId);
  await dana.goto("/inbox");
  await expect(dana.getByText(/נדחה: חסרות כמויות/)).toBeVisible();
  await gil.goto("/");
  await expect(gil.getByRole("link", { name: /פשטידת תרד/ }).first()).toBeVisible();
});

test("a contributor's proposed version waits for the owner, who accepts it", async ({
  browser,
}) => {
  const gil = await (await browser.newContext()).newPage();
  const gilEmail = await signIn(gil);
  execFileSync("node", ["scripts/seed-sample-book.mjs", gilEmail], { stdio: "inherit" });
  const gilId = await userId(gilEmail);

  const dana = await (await browser.newContext()).newPage();
  const danaId = await userId(await signIn(dana));

  const db = admin();
  const { data: owned } = await db
    .from("book_members")
    .select("book_id")
    .eq("user_id", gilId)
    .eq("role", "owner")
    .single();
  const bookId = owned!.book_id;
  await db.from("book_members").insert({ book_id: bookId, user_id: danaId, role: "contributor" });
  const { data: recipe } = await db
    .from("recipes")
    .select("id")
    .eq("book_id", bookId)
    .eq("title", "שקשוקה")
    .single();
  // Dana keeps a version of the shakshuka and sends it to Gil.
  await db.from("recipe_versions").insert({
    user_id: danaId,
    book_id: bookId,
    recipe_id: recipe!.id,
    name: "שקשוקה חריפה",
    ingredients: [{ id: "i1", display_text: "3 ביצים", quantity: null, unit: null }],
    steps: [{ id: "s1", text: "מבשלים" }],
    proposed_at: new Date().toISOString(),
  });

  await gil.goto("/inbox");
  await expect(gil.getByRole("heading", { name: /הצעות לגרסאות · 1/ })).toBeVisible();
  await gil.getByRole("button", { name: "קבלה כגרסה" }).click();
  await expect(gil.getByRole("heading", { name: /הצעות לגרסאות/ })).toHaveCount(0);

  // It's now one of Gil's own versions of the recipe.
  await gil.goto(`/recipe?id=${recipe!.id}`);
  await expect(gil.getByRole("button", { name: /^שקשוקה חריפה · / })).toBeVisible();
});
