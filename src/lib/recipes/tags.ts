export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 40;

/** A tag as typed: trimmed, spaces collapsed, no leading "#", cut to length. */
export const cleanTag = (raw: string) =>
  raw.trim().replace(/^#+/, "").replace(/\s+/g, " ").trim().slice(0, MAX_TAG_LENGTH);

/**
 * The tags after adding `raw` (which may hold several, split on commas):
 * empty ones dropped, no repeats (case aside), at most MAX_TAGS.
 */
export function addTags(current: string[], raw: string): string[] {
  const out = [...current];
  for (const part of raw.split(/[,،]/)) {
    const tag = cleanTag(part);
    if (!tag || out.length >= MAX_TAGS) continue;
    if (!out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
  }
  return out;
}
