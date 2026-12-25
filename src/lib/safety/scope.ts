/** Rights of the current user in the safety module (MP-22). Not "use server". */
import { isSuperAdmin, getMyPermissions, getUnitScopeIds } from "@/lib/rbac";

export type SafetyAccess = { manage: boolean; /** hse:inspect: inspects any unit, but manages nothing. */ inspect?: boolean; unitIds: ReadonlySet<string> };

export async function resolveSafetyAccess(userId: string, orgId: string): Promise<SafetyAccess> {
  const perms = (await isSuperAdmin(userId)) ? ["*"] : await getMyPermissions();
  const manage = perms.includes("*") || perms.includes("hse:manage");
  return { manage, inspect: manage || perms.includes("hse:inspect"), unitIds: new Set(!manage && perms.includes("hse:manage:unit") ? await getUnitScopeIds(userId, orgId) : []) };
}

export const isSafetyManager = (a: SafetyAccess) => a.manage || a.unitIds.size > 0;
