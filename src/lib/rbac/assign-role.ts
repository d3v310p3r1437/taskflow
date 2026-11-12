/** Хэрэглэгчид дүр оноох үеийн цэвэр шалгалт (DB/session-гүй). */

/**
 * Системийн бус админ системийн дүр оноох боломжгүй.
 * Мессеж буцаана, зөвшөөрөгдсөн бол null.
 */
export function checkRoleAssignable(args: {
  superAdmin: boolean;
  role: { isSystem: boolean; organizationId: string | null };
  userOrgId: string;
}): string | null {
  if (!args.superAdmin && args.role.isSystem) {
    return "Системийн дүр оноох эрх байхгүй.";
  }
  // AUTH-003 / Q-24: an org role only goes to users of that org (system roles have no org).
  if (args.role.organizationId !== null && args.role.organizationId !== args.userOrgId) {
    return "Өөр байгууллагын дүрийг оноох боломжгүй.";
  }
  return null;
}
