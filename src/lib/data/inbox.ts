import { supabase } from "@/lib/supabase/client";

export type Submission = {
  id: string;
  title: string;
  status: "pending" | "rejected";
  reviewNote: string | null;
  /** Who added it, by name or email; null once they've left. */
  author: string | null;
  sourceName: string | null;
  createdAt: string;
};

export type SubmissionLine = { id: string; text: string };
export type SubmissionBody = { ingredients: SubmissionLine[]; steps: SubmissionLine[] };

/**
 * What waits for a decision in a book: for the owner every contributor's
 * pending and rejected recipe, for a contributor their own (RLS decides).
 * Owners also clear rejected ones older than 30 days here.
 */
export async function listSubmissions(bookId: string, isOwner: boolean): Promise<Submission[]> {
  const db = supabase();
  if (isOwner) await db.rpc("purge_rejected", { p_book: bookId });
  const { data, error } = await db
    .from("recipes")
    .select(
      "id, title, status, review_note, source_name, created_at, profiles!recipes_created_by_fkey(display_name, email)",
    )
    .eq("book_id", bookId)
    .in("status", ["pending", "rejected"])
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status as "pending" | "rejected",
    reviewNote: r.review_note,
    author: r.profiles?.display_name || r.profiles?.email || null,
    sourceName: r.source_name,
    createdAt: r.created_at,
  }));
}

/** How many are waiting (owner) or not approved yet (contributor); 0 when none or unavailable. */
export async function countSubmissions(bookId: string): Promise<number> {
  const { count, error } = await supabase()
    .from("recipes")
    .select("id", { count: "exact", head: true })
    .eq("book_id", bookId)
    .in("status", ["pending", "rejected"]);
  if (error) throw error;
  // Version proposals waiting for an answer (the owner's, or a contributor's own).
  const proposals = await supabase()
    .from("recipe_versions")
    .select("id", { count: "exact", head: true })
    .eq("book_id", bookId)
    .not("proposed_at", "is", null)
    .is("decision", null);
  return (count ?? 0) + (proposals.error ? 0 : (proposals.count ?? 0));
}

export async function loadBody(recipeId: string): Promise<SubmissionBody> {
  const db = supabase();
  const [ing, steps] = await Promise.all([
    db.from("ingredients").select("id, display_text").eq("recipe_id", recipeId).order("position"),
    db.from("steps").select("id, text").eq("recipe_id", recipeId).order("position"),
  ]);
  if (ing.error) throw ing.error;
  if (steps.error) throw steps.error;
  return {
    ingredients: ing.data.map((i) => ({ id: i.id, text: i.display_text })),
    steps: steps.data.map((s) => ({ id: s.id, text: s.text })),
  };
}

const must = (error: { message: string } | null) => {
  if (error) throw error;
};

export async function saveTitle(id: string, title: string) {
  must((await supabase().from("recipes").update({ title: title.trim() }).eq("id", id)).error);
}

/** Edited text no longer matches the stored amount, so the amount is cleared. */
export async function saveIngredient(id: string, text: string) {
  must(
    (
      await supabase()
        .from("ingredients")
        .update({ display_text: text.trim(), quantity: null, unit: null })
        .eq("id", id)
    ).error,
  );
}

export async function saveStep(id: string, text: string) {
  must((await supabase().from("steps").update({ text: text.trim() }).eq("id", id)).error);
}

export async function removeIngredient(id: string) {
  must((await supabase().from("ingredients").delete().eq("id", id)).error);
}

export async function removeStep(id: string) {
  must((await supabase().from("steps").delete().eq("id", id)).error);
}

export async function approve(id: string) {
  must((await supabase().from("recipes").update({ status: "approved" }).eq("id", id)).error);
}

export async function reject(id: string, note: string) {
  must(
    (
      await supabase()
        .from("recipes")
        .update({ status: "rejected", review_note: note.trim() || null })
        .eq("id", id)
    ).error,
  );
}

/** The author fixed it: back to waiting. */
export async function resubmit(id: string) {
  must((await supabase().from("recipes").update({ status: "pending" }).eq("id", id)).error);
}

export async function approveAsVersion(id: string, targetId: string) {
  const { error } = await supabase().rpc("approve_as_version", {
    p_recipe: id,
    p_target: targetId,
  });
  must(error);
}

/** Approved recipes to attach a version to, by title. */
export async function approvedTitles(bookId: string): Promise<{ id: string; title: string }[]> {
  const { data, error } = await supabase()
    .from("recipes")
    .select("id, title")
    .eq("book_id", bookId)
    .eq("status", "approved")
    .order("title");
  if (error) throw error;
  return data;
}
