/**
 * "Д.Пүрэвдагва" — initial of lastName + "." + firstName.
 * Used wherever a compact employee name is needed (schedule matrix, charts).
 */
export function formatShortName(lastName: string | null | undefined, firstName: string | null | undefined): string {
  const initial = ((lastName ?? "").trim().charAt(0) || "?").toUpperCase();
  return `${initial}.${(firstName ?? "").trim()}`;
}
