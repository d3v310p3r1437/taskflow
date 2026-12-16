import { cache } from "react";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { withOrg } from "@/db/with-org";
import { organizationModules } from "@/db/schema/organization-modules";
import { getUserOrgId } from "@/lib/rbac/user-org";
import { readModulesFailOpen } from "./state-system";
import { MODULE_KEYS, type ModuleKey } from "./registry";

/**
 * RM-23 module state. No row = enabled; only `is_enabled=false` rows switch a module off.
 * NOTE: must not import `@/lib/rbac` statically — rbac/index.ts imports this file (cycle).
 * AuthError / session lookups use lazy `import()` inside the functions.
 * Request-free helpers (timers, after() jobs) live in ./state-system and are re-exported here.
 */

export { enabledFromRows, readModulesFailOpen, getOrgModulesSystem, type ModuleRow } from "./state-system";

export const getOrgModules = cache(async (orgId: string): Promise<ReadonlySet<ModuleKey>> =>
  readModulesFailOpen(orgId, () =>
    withOrg(orgId, (tx) =>
      tx
        .select({ moduleKey: organizationModules.moduleKey, isEnabled: organizationModules.isEnabled })
        .from(organizationModules)
        .where(eq(organizationModules.organizationId, orgId)),
    ),
  ),
);

const ALL_MODULES: ReadonlySet<ModuleKey> = new Set(MODULE_KEYS);

/** Modules of the current session's organization; no session / no org = all enabled. */
export const getMyModules = cache(async (): Promise<ReadonlySet<ModuleKey>> => {
  const { getActiveSession } = await import("@/lib/rbac");
  const session = await getActiveSession(await headers());
  if (!session?.user) return ALL_MODULES;
  const orgId = await getUserOrgId(session.user.id);
  // Deliberate fail-open: a user without an organization has no module rows and no org data to
  // protect, so there is nothing to switch off (R1).
  if (!orgId) return ALL_MODULES;
  return getOrgModules(orgId);
});

export async function isModuleEnabled(orgId: string, key: ModuleKey): Promise<boolean> {
  return (await getOrgModules(orgId)).has(key);
}

/** Server action / API guard: throws FORBIDDEN when the module is off for the caller's org. */
export async function requireModule(key: ModuleKey): Promise<void> {
  const { requireSession, AuthError } = await import("@/lib/rbac");
  const session = await requireSession();
  const orgId = await getUserOrgId(session.user.id);
  // Deliberate fail-open (same as getMyModules): no organization = no module rows, no org data.
  if (!orgId) return;
  if (!(await isModuleEnabled(orgId, key))) {
    throw new AuthError("FORBIDDEN", "Энэ модуль таны байгууллагад идэвхгүй байна.");
  }
}
