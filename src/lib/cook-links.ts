import { normalizeHebrew } from "@/lib/search/hebrew";

/**
 * Which ingredients a step uses (PRD §13.4, "ingredient↔step linking"), so
 * cook mode can show them right under the step. Matching is on Hebrew words:
 * a step word matches an ingredient's name when it starts with it, with or
 * without a one- or two-letter prefix ("הגזרים", "ובצל", "לשום"). A
 * multi-word name ("שמן זית") needs all its words; failing that, its first
 * word (the noun) is enough, unless another ingredient shares that noun.
 */

type Named = { id: string; canonicalName?: string | null; displayText: string };

const PREFIXES = new Set(["ו", "ה", "ב", "ל", "מ", "ש", "כ"]);
const MIN_WORD = 3;

/** A step word with 0, 1 or 2 leading prefix letters stripped. */
function variants(word: string): string[] {
  const out = [word];
  if (PREFIXES.has(word[0]) && word.length > 2) {
    out.push(word.slice(1));
    if (PREFIXES.has(word[1]) && word.length > 3) out.push(word.slice(2));
  }
  return out;
}

// What may follow a name: nothing, or a plural / possessive ending (ים is "ימ"
// after normalizeHebrew turns final letters into regular ones). "שומרים" is
// not "שום" plus an ending.
const ENDING = /^(|י|ה|ת|ו|ימ|ות|יות|ימ|יה)$/;

const matches = (stepWords: string[], name: string) =>
  stepWords.some((w) =>
    variants(w).some((v) => v.startsWith(name) && ENDING.test(v.slice(name.length))),
  );

/** The name to look for: the canonical one, else the line without amounts and preparation. */
function nameWords(i: Named): string[] {
  const base = i.canonicalName?.trim() || i.displayText.split(/[,(]/)[0];
  return normalizeHebrew(base)
    .split(" ")
    .filter((w) => w && !/^\d/.test(w));
}

/** The ingredients mentioned in `stepText`, in the order the recipe lists them. */
export function ingredientsInStep<T extends Named>(stepText: string, ingredients: T[]): T[] {
  const stepWords = normalizeHebrew(stepText).split(" ").filter(Boolean);
  if (stepWords.length === 0) return [];

  const names = new Map(ingredients.map((i) => [i.id, nameWords(i)]));
  const heads = new Map<string, number>();
  for (const words of names.values())
    if (words[0]) heads.set(words[0], (heads.get(words[0]) ?? 0) + 1);

  return ingredients.filter((i) => {
    const words = names.get(i.id)!;
    if (words.length === 0 || words.some((w) => w.length < 2)) return false;
    if (words.every((w) => w.length >= MIN_WORD && matches(stepWords, w))) return true;
    // Shared noun ("שמן זית" / "שמן קנולה"): don't guess which one the step means.
    return words.length > 1 && words[0].length >= MIN_WORD && heads.get(words[0]) === 1
      ? matches(stepWords, words[0])
      : false;
  });
}
