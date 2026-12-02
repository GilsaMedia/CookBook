/**
 * Scaling a recipe to a different number of servings. Ingredient text is
 * free-form ("2 כוסות עדשים כתומות"), so only a number at the start of the
 * line is scaled (whole, decimal, "1/2", "½", "1 1/2" or a range "2-3");
 * a line with no leading number ("מלח ופלפל") stays as written.
 */

const VULGAR: Record<string, number> = {
  "½": 0.5,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 0.25,
  "¾": 0.75,
  "⅛": 0.125,
};

/** One amount at the start of a line: "1 1/2", "1/2", "½", "1½", "2.5", "3". */
const AMOUNT = String.raw`(?:\d+\s*[½⅓⅔¼¾⅛]|\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?|[½⅓⅔¼¾⅛])`;
const LEADING = new RegExp(
  String.raw`^(\s*)(${AMOUNT})(?:(\s*[-–]\s*)(${AMOUNT}))?(?=\s|$|[^\d/.,½⅓⅔¼¾⅛])`,
);

/** The number an amount string stands for, or null. */
export function parseAmount(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d+)\s*([½⅓⅔¼¾⅛])$/))) return Number(m[1]) + VULGAR[m[2]];
  if (s in VULGAR) return VULGAR[s];
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return Number(m[2]) ? Number(m[1]) / Number(m[2]) : null;
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

/** A scaled amount as people write it: quarters as ½ ¼ ¾, else up to 2 decimals. */
export function formatAmount(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const whole = Math.floor(rounded + 1e-9);
  const frac = rounded - whole;
  const glyph = [
    [0.5, "½"],
    [0.25, "¼"],
    [0.75, "¾"],
  ].find(([f]) => Math.abs(frac - (f as number)) < 0.02);
  if (glyph) return whole > 0 ? `${whole}${glyph[1]}` : String(glyph[1]);
  return String(rounded);
}

/** The line with its leading amount multiplied by `factor`. */
export function scaleText(text: string, factor: number): string {
  if (!Number.isFinite(factor) || factor <= 0 || Math.abs(factor - 1) < 1e-9) return text;
  const m = text.match(LEADING);
  if (!m) return text;
  const first = parseAmount(m[2]);
  if (first === null) return text;
  const second = m[4] ? parseAmount(m[4]) : null;
  if (m[4] && second === null) return text;
  const scaled =
    formatAmount(first * factor) +
    (second === null ? "" : `${m[3]}${formatAmount(second * factor)}`);
  return `${m[1]}${scaled}${text.slice(m[0].length)}`;
}

export const MIN_SERVINGS = 1;
export const MAX_SERVINGS = 99;

/** Servings after a tap: whole numbers, kept within bounds. */
export const stepServings = (current: number, delta: 1 | -1) =>
  Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, Math.round(current) + delta));

/** How much to multiply by to go from the recipe's servings to the chosen ones. */
export const scaleFactor = (base: number | null, chosen: number | null) =>
  base && chosen ? chosen / base : 1;
