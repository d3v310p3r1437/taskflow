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
 * Narrow self-scoped keys (own profile, taking assigned quizzes) that an org-admin hands out via
 * the default HR / quiz-taker roles without holding them — exempt from the ceiling.
 */
export const SELF_SCOPED_PERMISSION_KEYS: ReadonlySet<string> = new Set(["employee:read-own", "quiz:take"]);

/**
 * AUTH-004 ceiling for a non-super-admin editing or assigning a role: every key being ADDED must be
 * one the editor holds (or a self-scoped key) and must not be platform-level. Keys already on the role may stay or be removed.
 * Returns the offending keys (empty = allowed).
 */
export function findUngrantableKeys(args: {
  addedKeys: string[];
  editorKeys: ReadonlySet<string>;
}): string[] {
  return args.addedKeys.filter(
    (k) => isPlatformPermission(k) || (!args.editorKeys.has(k) && !SELF_SCOPED_PERMISSION_KEYS.has(k)),
  );
}
