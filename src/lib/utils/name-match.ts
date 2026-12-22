/**
 * Client-side employee name search: every word of the query must occur in the last or first name,
 * in any order and case. Dots separate words too, so the displayed short form "Д.Болд" is found.
 * An empty query matches everyone.
 */
export function matchesPersonName(
  query: string,
  person: { lastName: string | null; firstName: string | null },
): boolean {
  const names = [person.lastName ?? "", person.firstName ?? ""].map((n) => n.toLowerCase());
  return query
    .toLowerCase()
    .split(/[\s.]+/)
    .filter(Boolean)
    .every((word) => names.some((n) => n.includes(word)));
}
