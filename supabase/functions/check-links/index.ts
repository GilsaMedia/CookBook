// The `check-links` Edge Function: does the page a recipe was taken from
// still open? Owner-only. Body: { bookId }. It checks up to 15 of the book's
// unchecked recipe links (or ones last checked over 30 days ago), from
// public addresses only, and writes the answer with the owner's own
// session, so RLS decides who may. No AI, so no AI quota.
//
// A link is "ok" when the page answers (any page, any size) and "broken"
// when it doesn't open (an error status, no answer). Addresses that aren't
// public are left unchecked.
import { createClient } from "npm:@supabase/supabase-js@2";
import { FetchBlocked, safeFetch } from "../_shared/safe-fetch.ts";

const ORIGINS = (
  Deno.env.get("AI_ALLOWED_ORIGINS") ??
  "https://gilsamedia.github.io,http://localhost:3000,http://localhost:3100"
)
  .split(",")
  .map((o) => o.trim());

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BATCH = 15;
const STALE_DAYS = 30;

/** true: opens; false: broken; null: can't be checked from here. */
export async function checkLink(url: string): Promise<boolean | null> {
  try {
    await safeFetch(url, { maxBytes: 64 * 1024, timeoutMs: 8_000, accept: /.*/ });
    return true;
  } catch (e) {
    const code = e instanceof FetchBlocked ? e.message : "fetch_failed";
    // Reachable but big or not a page: it exists.
    if (code === "too_large" || code === "wrong_type") return true;
    if (code === "bad_url" || code === "blocked_url") return null;
    return false;
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const cors: Record<string, string> = {
    "Access-Control-Allow-Origin": origin && ORIGINS.includes(origin) ? origin : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "content-type": "application/json" },
    });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method" });
  if (origin && !ORIGINS.includes(origin)) return reply(403, { error: "origin" });

  const authorization = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(authorization)) return reply(401, { error: "signed_out" });
  const publicKey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const db = createClient(Deno.env.get("SUPABASE_URL")!, publicKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: auth } = await db.auth.getUser(authorization.replace(/^Bearer\s+/i, ""));
  if (!auth.user) return reply(401, { error: "signed_out" });

  let body: { bookId?: string };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "bad_request" });
  }
  if (!UUID.test(body.bookId ?? "")) return reply(400, { error: "bad_request" });

  // Only the book's owner (RLS shows a member their own row only).
  const { data: member } = await db
    .from("book_members")
    .select("role")
    .eq("book_id", body.bookId!)
    .eq("user_id", auth.user.id)
    .is("revoked_at", null)
    .maybeSingle();
  if (member?.role !== "owner") return reply(403, { error: "not_owner" });

  const stale = new Date(Date.now() - STALE_DAYS * 86_400_000).toISOString();
  const due = `source_checked_at.is.null,source_checked_at.lt.${stale}`;
  const { data: recipes, error } = await db
    .from("recipes")
    .select("id, source_url")
    .eq("book_id", body.bookId!)
    .not("source_url", "is", null)
    .or(due)
    .order("source_checked_at", { ascending: true, nullsFirst: true })
    .limit(BATCH);
  if (error) return reply(500, { error: "failed" });

  let broken = 0;
  let unchecked = 0;
  const now = new Date().toISOString();
  // Five at a time: polite to the sites, and well inside the time limit.
  for (let i = 0; i < recipes.length; i += 5) {
    await Promise.all(
      recipes.slice(i, i + 5).map(async (r) => {
        const ok = await checkLink(r.source_url!);
        if (ok === null) {
          unchecked++;
          // Not checkable from here: stamp it so it isn't retried every time.
          await db.from("recipes").update({ source_checked_at: now }).eq("id", r.id);
          return;
        }
        if (!ok) broken++;
        await db.from("recipes").update({ source_ok: ok, source_checked_at: now }).eq("id", r.id);
      }),
    );
  }

  const { count } = await db
    .from("recipes")
    .select("id", { count: "exact", head: true })
    .eq("book_id", body.bookId!)
    .not("source_url", "is", null)
    .or(due);
  return reply(200, { checked: recipes.length, broken, unchecked, remaining: count ?? 0 });
});
