/**
 * Who sees whose attendance (MP-01) — the plans scope pattern. Not "use server".
 *   attendance:manage (or super-admin) → everyone in the org.
 *   attendance:manage:unit             → members of the user's units and their descendants; fail-closed.
 */
import { isSuperAdmin, getMyPermissions, getUnitScopeIds } from "@/lib/rbac";

export type AttendanceScope = { all: boolean; unitIds: Set<string> };

export async function resolveAttendanceScope(userId: string, orgId: string): Promise<AttendanceScope> {
  if (await isSuperAdmin(userId)) return { all: true, unitIds: new Set() };
  const perms = await getMyPermissions();
  if (perms.includes("*") || perms.includes("attendance:manage")) return { all: true, unitIds: new Set() };
  if (perms.includes("attendance:manage:unit")) return { all: false, unitIds: new Set(await getUnitScopeIds(userId, orgId)) };
  return { all: false, unitIds: new Set() };
}

export const isAttendanceManager = (s: AttendanceScope) => s.all || s.unitIds.size > 0;
