import { sql } from "drizzle-orm";
import { check, type AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * DB-006 / D-41 (8.7d): CHECK that a status column holds one of the code's allowed values.
 * The values come from the same `as const` list the app validates with, so adding a status
 * means changing that list (and pushing the schema) — one source of truth.
 */
export function statusCheck(name: string, column: AnyPgColumn, values: readonly string[]) {
  const list = values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
  return check(name, sql`${column} IN (${sql.raw(list)})`);
}
