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
