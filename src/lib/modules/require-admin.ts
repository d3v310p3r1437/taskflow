import { requirePermission, isSuperAdmin, AuthError } from "@/lib/rbac";

/**
 * RM-23: super-admin only (platform permission + explicit super-admin check, like
 * toggleOrganizationActive). Lives outside the "use server" file so it is unit-testable.
 */
export async function requireModuleAdmin() {
  const session = await requirePermission("organizations:modules");
  if (!(await isSuperAdmin(session.user.id))) {
    throw new AuthError("FORBIDDEN", "Модулийг зөвхөн супер админ тохируулна.");
  }
  return session;
}
