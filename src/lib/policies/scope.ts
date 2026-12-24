/** Who manages policies and who sees which part of the report (MP-18). Not "use server". */
import { isSuperAdmin, getMyPermissions, getUnitScopeIds } from "@/lib/rbac";

export type PolicyAccess = {
  manage: boolean;
  /** Report: everyone, the people of these units, or nobody (null). */
  report: "all" | ReadonlySet<string> | null;
};

export async function resolvePolicyAccess(userId: string, orgId: string): Promise<PolicyAccess> {
  const perms = (await isSuperAdmin(userId)) ? ["*"] : await getMyPermissions();
  const manage = perms.includes("*") || perms.includes("policy:manage");
  if (manage || perms.includes("policy:report")) return { manage, report: "all" };
  if (perms.includes("policy:report:unit")) return { manage, report: new Set(await getUnitScopeIds(userId, orgId)) };
  return { manage, report: null };
}
