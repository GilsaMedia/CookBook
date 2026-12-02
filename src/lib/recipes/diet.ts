import { normalizeHebrew } from "@/lib/search/hebrew";

/**
 * Diet filters (Phase 3): vegetarian, vegan, gluten-free, dairy-free, worked
 * out from a recipe's ingredients. It's an estimate: a recipe is marked
 * only when none of its ingredients is known to break the diet, and the
 * app says so. Better to miss a vegan dish than to call a dish with
 * butter vegan.
 */

export type Diet = "vegetarian" | "vegan" | "glutenFree" | "dairyFree";
export const DIETS: Diet[] = ["vegetarian", "vegan", "glutenFree", "dairyFree"];

export type DietIngredient = { name: string; section?: string | null };

const words = (list: string[]) => list.map((w) => normalizeHebrew(w));

const MEAT = words([
  "עוף",
  "חזה",
  "כרעיים",
  "בקר",
  "בשר",
  "כבש",
  "טלה",
  "הודו",
  "שניצל",
  "קציצ",
  "המבורגר",
  "נקניק",
  "נקניקיה",
  "סטייק",
  "אנטריקוט",
  "צלי",
  "פולקע",
  "כבד",
  "סלמון",
  "טונה",
  "בורי",
  "אמנון",
  "לוקוס",
  "פילה",
  "אנשובי",
  "סרדין",
  "שרימפס",
  "קלמרי",
  "בייקון",
  "חזיר",
]);
// Short words that would also start other words ("שוק" / "שוקולד", "דג" / "דגנים"): whole words only.
const MEAT_EXACT = words(["שוק", "דג", "דגים", "דגי"]);
const DAIRY = words([
  "חלב",
  "שמנת",
  "גבינ",
  "חמאה",
  "יוגורט",
  "קפיר",
  "מוצרלה",
  "פרמזן",
  "ריקוטה",
  "קוטג",
  "לבנה",
  "שמנת",
  "מסקרפונה",
  "פטה",
  "גאודה",
]);
const EGG_HONEY = words(["ביצה", "ביצים", "חלמון", "חלבון", "דבש", "מיונז"]);
const GLUTEN = words([
  "קמח",
  "פסטה",
  "ספגטי",
  "אטריות",
  "לחם",
  "פירורי",
  "לחמני",
  "פיתה",
  "בגט",
  "טורטייה",
  "בורגול",
  "קוסקוס",
  "פתיתים",
  "שעורה",
  "שיבולת",
  "סולת",
  "חיטה",
  "בצק",
  "עלי",
  "בירה",
  "סויה",
  "קורנפלקס",
  "גרנולה",
]);
// "קמח שקדים" and the like: flour that isn't wheat.
const SAFE_FLOUR = words(["שקדימ", "אורז", "תירס", "חומוס", "כוסמת", "קוקוס", "טפיוקה", "תפוחי"]);

/** Whether a normalized ingredient name has a word starting with one of the stems. */
const has = (name: string, stems: string[]) =>
  name.split(" ").some((w) => stems.some((s) => w.startsWith(s)));

export function dietsOf(ingredients: DietIngredient[]): Diet[] {
  if (ingredients.length === 0) return [];
  const names = ingredients.map((i) => normalizeHebrew(i.name));
  const sections = ingredients.map((i) => i.section ?? "");

  const meat = names.some(
    (n, i) =>
      sections[i] === "meat_fish" ||
      has(n, MEAT) ||
      n.split(" ").some((w) => MEAT_EXACT.includes(w)),
  );
  const dairy = names.some((n) => has(n, DAIRY));
  const eggHoney = names.some((n) => has(n, EGG_HONEY));
  // "עלי" (leaves) are not pastry: only count it with a pastry word beside it.
  const gluten = names.some((n) => {
    if (
      has(
        n,
        GLUTEN.filter((g) => g !== normalizeHebrew("עלי")),
      )
    ) {
      return !(has(n, words(["קמח"])) && has(n, SAFE_FLOUR));
    }
    return has(n, words(["עלי"])) && has(n, words(["בצק", "פילו", "מחמצת"]));
  });

  const out: Diet[] = [];
  if (!meat) out.push("vegetarian");
  if (!meat && !dairy && !eggHoney) out.push("vegan");
  if (!gluten) out.push("glutenFree");
  if (!dairy) out.push("dairyFree");
  return out;
}

/** Whether a recipe's diets include every one asked for. */
export const fits = (have: Diet[], asked: Diet[]) => asked.every((d) => have.includes(d));
