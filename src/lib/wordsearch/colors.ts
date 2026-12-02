// Олдсон үг тус бүрийг тэмдэглэх 8 preset өнгө — WordSearchPlayGrid (тоглох үед) болон
// WordSearchResultClient (үр дүнгийн харагдац) хоёулаа ХУВААЛЦДАГ (давхардуулахгүй).
export const WORDSEARCH_FOUND_COLORS = [
  "bg-success-subtle border-success",
  "bg-info-subtle border-info",
  "bg-warning-subtle border-warning",
  "bg-danger-subtle border-danger",
  "bg-chart-3/15 border-chart-3",
  "bg-chart-6/15 border-chart-6",
  "bg-chart-2/15 border-chart-2",
  "bg-chart-5/15 border-chart-5",
];

// Ring (outer frame) counterparts of WORDSEARCH_FOUND_COLORS, same order.
const WORDSEARCH_RING_COLORS = [
  "ring-success",
  "ring-info",
  "ring-warning",
  "ring-danger",
  "ring-chart-3",
  "ring-chart-6",
  "ring-chart-2",
  "ring-chart-5",
];

/**
 * U-15: classes for a cell shared by several found words, in the order they were found.
 * The latest word keeps the fill + inner border; the word found before it stays visible as an
 * outer ring instead of being painted over.
 */
export function foundCellClass(colorStack: readonly number[]): string {
  const latest = colorStack[colorStack.length - 1];
  const base = WORDSEARCH_FOUND_COLORS[latest % WORDSEARCH_FOUND_COLORS.length];
  if (colorStack.length < 2) return base;
  const prev = colorStack[colorStack.length - 2];
  // Same palette slot (8+ words) would hide the ring — fall back to a neutral one.
  const ring = prev % WORDSEARCH_RING_COLORS.length === latest % WORDSEARCH_RING_COLORS.length
    ? "ring-foreground"
    : WORDSEARCH_RING_COLORS[prev % WORDSEARCH_RING_COLORS.length];
  return `${base} relative z-10 ring-2 ${ring}`;
}
