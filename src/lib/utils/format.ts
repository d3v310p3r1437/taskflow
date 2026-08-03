/**
 * System-wide date/time formatting standard.
 * Date-only fields (birthdate, meeting_date, due_date): formatDate → "yyyy-MM-dd"
 * Timestamp fields (created_at, submitted_at, evaluated_at): formatDateTime → "yyyy-MM-dd HH:mm:ss"
 */

export function formatDate(value: string | Date): string {
  if (typeof value === "string") {
    // PostgreSQL date strings ("2026-06-18") — slice to avoid timezone shifts.
    return value.substring(0, 10);
  }
  const y   = value.getFullYear();
  const mo  = String(value.getMonth() + 1).padStart(2, "0");
  const d   = String(value.getDate()).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}

/**
 * Number formatting with thousands grouping (e.g. 20961 → "20,961").
 * Single formatter instance — reuse everywhere instead of inline Intl calls.
 */
const numberFormatter = new Intl.NumberFormat("mn-MN");
export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

/**
 * Roman numeral (I, II, III, IV, …) — эзэлсэн байр зэрэг ranking-д.
 * Эерэг бүхэл тоо биш бол буцаж string болгож буцаана.
 */
const ROMAN_UNITS: [number, string][] = [
  [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
  [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
  [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
];
export function toRoman(value: number): string {
  if (!Number.isInteger(value) || value <= 0) return String(value);
  let n = value;
  let out = "";
  for (const [num, sym] of ROMAN_UNITS) {
    while (n >= num) { out += sym; n -= num; }
  }
  return out;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (value == null) return "";
  const dt  = typeof value === "string" ? new Date(value) : value;
  const y   = dt.getFullYear();
  const mo  = String(dt.getMonth() + 1).padStart(2, "0");
  const d   = String(dt.getDate()).padStart(2, "0");
  const h   = String(dt.getHours()).padStart(2, "0");
  const min = String(dt.getMinutes()).padStart(2, "0");
  const s   = String(dt.getSeconds()).padStart(2, "0");
  return `${y}-${mo}-${d} ${h}:${min}:${s}`;
}
