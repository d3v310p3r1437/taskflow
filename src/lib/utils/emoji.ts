// Matches one "visual emoji" — core glyph + optional skin tone + optional ZWJ chain
const EMOJI_RE =
  /\p{Extended_Pictographic}(?:[\u{1F3FB}-\u{1F3FF}]|️)?(?:‍(?:\p{Extended_Pictographic}(?:[\u{1F3FB}-\u{1F3FF}]|️)?))*/gu;

/** True if text contains only 1–maxCount emoji with no other characters. */
export function isEmojiOnly(text: string, maxCount = 3): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  const matches = [...trimmed.matchAll(EMOJI_RE)];
  if (matches.length === 0 || matches.length > maxCount) return false;
  return matches.map((m) => m[0]).join("") === trimmed;
}

/** Count visual emoji in text (same regex). */
export function countEmoji(text: string): number {
  return [...text.trim().matchAll(EMOJI_RE)].length;
}
