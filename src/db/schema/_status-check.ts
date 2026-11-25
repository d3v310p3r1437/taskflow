import { sql } from "drizzle-orm";
import { check, type AnyPgColumn } from "drizzle-orm/pg-core";

/** FNV-1a (32-bit) of the value list, 8 hex chars. */
export function statusValuesHash(values: readonly string[]): string {
  let h = 0x811c9dc5;
  for (const ch of values.join(",")) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** `<base>_<hash of the values>` — see statusCheck. */
export function statusCheckName(base: string, values: readonly string[]): string {
  return `${base}_${statusValuesHash(values)}`;
}

/**
 * DB-006 / D-41 (8.7d): CHECK that a status column holds one of the code's allowed values.
 * The values come from the same `as const` list the app validates with.
 *
 * The constraint name carries a hash of the list: drizzle-kit push ignores a CHECK whose name
 * is unchanged but whose expression changed, so a new status would otherwise never reach the
 * DB (and its writes would fail with 23514). With the hash, changing the list renames the
 * constraint and push drops the old one and adds the new one.
 */
export function statusCheck(base: string, column: AnyPgColumn, values: readonly string[]) {
  const list = values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
  return check(statusCheckName(base, values), sql`${column} IN (${sql.raw(list)})`);
}
