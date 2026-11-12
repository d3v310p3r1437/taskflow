// Server-only query helpers (NOT a "use server" module — never callable from the client, SEC-001).
// Cross-tenant FK guard (3.3): a row may only reference rows of its own organization.
import { and, eq, inArray } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { AuthError } from "@/lib/rbac";

/** Any table with `id` + `organization_id` columns. */
export type OrgScopedTable = PgTable & { id: PgColumn; organizationId: PgColumn };

export const CROSS_ORG_MESSAGE = "Сонгосон бичлэг энэ байгууллагад харьяалагддаггүй.";

/** Distinct non-empty ids (null / undefined / "" are skipped — an unset optional FK is allowed). */
export function normalizeIds(ids: string | null | undefined | ReadonlyArray<string | null | undefined>): string[] {
  const list = Array.isArray(ids) ? ids : [ids];
  return [...new Set(list.filter((v): v is string => typeof v === "string" && v.length > 0))];
}

/** True when every given id exists in `table` and belongs to `orgId`. Empty input → true. */
export async function allInOrg(
  table: OrgScopedTable,
  ids: string | null | undefined | ReadonlyArray<string | null | undefined>,
  orgId: string,
): Promise<boolean> {
  const wanted = normalizeIds(ids);
  if (wanted.length === 0) return true;
  const rows = (await db
    .select({ id: table.id })
    .from(table as PgTable)
    .where(and(inArray(table.id, wanted), eq(table.organizationId, orgId)))) as { id: string }[];
  const found = new Set(rows.map((r) => r.id));
  return wanted.every((id) => found.has(id));
}

/**
 * Throws FORBIDDEN (Mongolian message) unless every given id belongs to `orgId`.
 * Use for every client-supplied FK before insert/update.
 */
export async function assertSameOrg(
  table: OrgScopedTable,
  ids: string | null | undefined | ReadonlyArray<string | null | undefined>,
  orgId: string,
  message: string = CROSS_ORG_MESSAGE,
): Promise<void> {
  if (!(await allInOrg(table, ids, orgId))) throw new AuthError("FORBIDDEN", message);
}
