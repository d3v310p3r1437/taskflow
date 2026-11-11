/** RBAC-ийн цэвэр тааруулалт (DB/session-гүй). */

/** "super-admin" нь is_system=true + нэр "super-admin" дүртэй хэрэглэгч. */
export function hasSuperAdminRole(rolesList: { name: string; isSystem: boolean }[]): boolean {
  return rolesList.some((r) => r.isSystem && r.name === "super-admin");
}

/** Олгогдсон эрхийн түлхүүрүүдэд шаардсан түлхүүр байгаа эсэх (яг таарах; wildcard-гүй). */
export function isPermissionGranted(grantedKeys: string[], key: string): boolean {
  return grantedKeys.some((k) => k === key);
}

/** Шаардсан түлхүүрүүдийн ядаж нэг нь олгогдсон эсэх. */
export function isAnyPermissionGranted(grantedKeys: string[], keys: string[]): boolean {
  const set = new Set(grantedKeys);
  return keys.some((k) => set.has(k));
}
