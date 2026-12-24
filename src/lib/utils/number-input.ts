/** Text ↔ number helpers of <NumberInput> (thousands separators while typing). Pure, client-safe. */

/** What the user typed or pasted → a plain decimal string ("1,500,000.5" → "1500000.5"); "" when nothing usable. */
export function toRawNumber(text: string, opts: { negative?: boolean } = {}): string {
  const minus = opts.negative && /^\s*-/.test(text) ? "-" : "";
  let s = text.replace(/[^\d.]/g, "");
  // "1.500.000": several dots can only be separators
  if ((s.match(/\./g) ?? []).length > 1) s = s.replace(/\./g, "");
  const [int = "", frac] = s.split(".");
  const whole = int.replace(/^0+(?=\d)/, "");
  return minus + (frac === undefined ? whole : `${whole || "0"}.${frac}`);
}

/** Plain decimal string → grouped for display ("1500000.5" → "1,500,000.5"); an unfinished "12." is kept. */
export function groupNumber(raw: string): string {
  const [, sign = "", int = "", rest = ""] = /^(-?)(\d*)(.*)$/.exec(raw) ?? [];
  return sign + int.replace(/\B(?=(\d{3})+$)/g, ",") + rest;
}

/** Caret position in `grouped` that has `count` digits/dots/minus signs before it. */
export function caretAfter(grouped: string, count: number): number {
  let i = 0;
  for (let seen = 0; i < grouped.length && seen < count; i++) if (grouped[i] !== ",") seen++;
  return i;
}
