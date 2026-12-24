/** Rights of the current user in the petitions module (MP-19). Not "use server". */
import { isSuperAdmin, getMyPermissions, getUnitScopeIds } from "@/lib/rbac";

export type PetitionAccess = { manage: boolean; register: boolean; unitIds: ReadonlySet<string> };

export async function resolvePetitionAccess(userId: string, orgId: string): Promise<PetitionAccess> {
  const perms = (await isSuperAdmin(userId)) ? ["*"] : await getMyPermissions();
  const manage = perms.includes("*") || perms.includes("petition:manage");
  return {
    manage,
    register: manage || perms.includes("petition:register"),
    unitIds: new Set(!manage && perms.includes("petition:manage:unit") ? await getUnitScopeIds(userId, orgId) : []),
  };
}

export const isPetitionManager = (a: PetitionAccess) => a.manage || a.unitIds.size > 0;
