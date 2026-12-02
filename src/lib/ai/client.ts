import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase/client";
import { z } from "zod";
import { importResponseSchema, type ImportResponse } from "./schema";

/** Error codes from the `ai` Edge Function, plus "invalid" for a malformed answer. */
export class AiError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

// Worth one automatic retry: the model's answer didn't validate or it hiccuped.
const RETRYABLE = new Set(["invalid", "ai_failed"]);

async function callOnce(body: object): Promise<ImportResponse> {
  const { data, error } = await supabase().functions.invoke("ai", { body });
  if (error) {
    const code =
      error instanceof FunctionsHttpError
        ? ((await error.context.json().catch(() => null))?.error ?? "ai_failed")
        : "ai_unavailable";
    throw new AiError(code);
  }
  const parsed = importResponseSchema.safeParse(data);
  if (!parsed.success) throw new AiError("invalid");
  return parsed.data;
}

/**
 * Asks the AI to structure a recipe from a link, pasted text or a photo (base64 JPEG). All access
 * checks happen on the server; this only retries once on a bad answer.
 */
export async function importRecipe(
  bookId: string,
  kind: "url" | "text" | "photo",
  input: string,
): Promise<ImportResponse> {
  const task =
    kind === "url" ? "import_url" : kind === "photo" ? "structure_photo" : "structure_recipe";
  const body = { task, bookId, input };
  try {
    return await callOnce(body);
  } catch (e) {
    if (e instanceof AiError && RETRYABLE.has(e.code)) return callOnce(body);
    throw e;
  }
}

const foundSchema = z.object({
  recipes: z.array(
    z.object({
      title: z.string(),
      category: z.string().nullable(),
      start: z.number().int(),
      end: z.number().int(),
      source_url: z.string().nullable(),
    }),
  ),
});

/**
 * Asks Claude where the recipes are in each piece of a document, two
 * pieces at a time (the AI server's limit). Each piece is one AI call.
 */
export async function findRecipes(
  bookId: string,
  prompts: string[],
  onProgress: (done: number, total: number) => void,
): Promise<z.infer<typeof foundSchema>["recipes"]> {
  const results: z.infer<typeof foundSchema>["recipes"][] = [];
  let done = 0;
  const one = async (input: string) => {
    for (let attempt = 0; ; attempt++) {
      const { data, error } = await supabase().functions.invoke("ai", {
        body: { task: "split_document", bookId, input },
      });
      if (!error) {
        const parsed = foundSchema.safeParse(data?.result);
        if (parsed.success) return parsed.data.recipes;
        if (attempt === 0) continue;
        throw new AiError("invalid");
      }
      const code =
        error instanceof FunctionsHttpError
          ? ((await error.context.json().catch(() => null))?.error ?? "ai_failed")
          : "ai_unavailable";
      if (attempt === 0 && RETRYABLE.has(code)) continue;
      throw new AiError(code);
    }
  };
  for (let i = 0; i < prompts.length; i += 2) {
    const batch = await Promise.all(prompts.slice(i, i + 2).map(one));
    results.push(...batch);
    done += batch.length;
    onProgress(done, prompts.length);
  }
  return results.flat();
}

const explainSchema = z.object({ summary: z.string().trim().min(1).max(1000) });

/**
 * Asks Claude why a menu works, from the dishes and the reasons the rules
 * gave (nothing else is sent). One AI call, counted against the book's
 * daily limit like an import.
 */
export async function explainMenu(
  bookId: string,
  picks: { title: string; slot: string; reasons: string[] }[],
  alreadyInMeal: string[],
): Promise<string> {
  const input = JSON.stringify({ already_in_meal: alreadyInMeal, added: picks }).slice(0, 4_000);
  const { data, error } = await supabase().functions.invoke("ai", {
    body: { task: "explain_menu", bookId, input },
  });
  if (error) throw new AiError("ai_failed");
  const parsed = explainSchema.safeParse(data?.result);
  if (!parsed.success) throw new AiError("invalid");
  return parsed.data.summary;
}
