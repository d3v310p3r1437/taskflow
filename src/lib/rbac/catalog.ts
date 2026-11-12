/**
 * Permission catalog — first slice (RBAC_PROPOSAL Б, phase 3): which keys are platform-level.
 * Platform keys act across organizations; only a super-admin may grant them (AUTH-004).
 * Phase 4 grows this into the single source of labels, modules and default roles.
 */
export const PLATFORM_PERMISSION_KEYS: ReadonlySet<string> = new Set([
  "organizations:create",
  "organizations:toggle",
]);

export function isPlatformPermission(key: string): boolean {
  return PLATFORM_PERMISSION_KEYS.has(key);
}

/**
 * AUTH-004 ceiling for a non-super-admin editing a role: every key being ADDED must be one the
 * editor holds and must not be platform-level. Keys already on the role may stay or be removed.
 * Returns the offending keys (empty = allowed).
 */
export function findUngrantableKeys(args: {
  addedKeys: string[];
  editorKeys: ReadonlySet<string>;
}): string[] {
  return args.addedKeys.filter((k) => isPlatformPermission(k) || !args.editorKeys.has(k));
}
