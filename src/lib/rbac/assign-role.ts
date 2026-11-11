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
  return null;
}
