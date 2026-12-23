/** Who manages whose business trips (MP-17) — the attendance scope pattern. Not "use server". */
import { isSuperAdmin, getMyPermissions, getUnitScopeIds } from "@/lib/rbac";
import type { TripScope } from "./rules";

export async function resolveTripScope(userId: string, orgId: string): Promise<TripScope> {
  if (await isSuperAdmin(userId)) return { all: true, unitIds: new Set() };
  const perms = await getMyPermissions();
  if (perms.includes("*") || perms.includes("trip:manage")) return { all: true, unitIds: new Set() };
  if (perms.includes("trip:manage:unit")) return { all: false, unitIds: new Set(await getUnitScopeIds(userId, orgId)) };
  return { all: false, unitIds: new Set() };
}

export const isTripManager = (s: TripScope) => s.all || s.unitIds.size > 0;
