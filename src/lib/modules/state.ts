import { cache } from "react";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { dbSystem } from "@/db";
import { withOrg } from "@/db/with-org";
import { organizationModules } from "@/db/schema/organization-modules";
import { getUserOrgId } from "@/lib/rbac/user-org";
import { log } from "@/lib/log";
import { MODULE_KEYS, type ModuleKey } from "./registry";

/**
 * RM-23 module state. No row = enabled; only `is_enabled=false` rows switch a module off.
 * NOTE: must not import `@/lib/rbac` statically — rbac/index.ts imports this file (cycle).
 * AuthError / session lookups use lazy `import()` inside the functions.
 */

export type ModuleRow = { moduleKey: string; isEnabled: boolean };

/** Pure: all modules minus the ones a row switches off. Unknown keys are ignored. */
export function enabledFromRows(rows: readonly ModuleRow[]): ReadonlySet<ModuleKey> {
  const off = new Set(rows.filter((r) => !r.isEnabled).map((r) => r.moduleKey));
  return new Set(MODULE_KEYS.filter((k) => !off.has(k)));
}

/**
 * Reads the org's rows through `read`; a read error (table missing, DB hiccup) FAILS OPEN — every
 * module enabled, one JSON log line. An outage of this optional table must never lock every user
 * out (same principle as the compliance gate, QUIZ-007); permissions still apply.
 */
export async function readModulesFailOpen(
  orgId: string,
  read: () => Promise<readonly ModuleRow[]>,
): Promise<ReadonlySet<ModuleKey>> {
  try {
    return enabledFromRows(await read());
  } catch (err) {
    log.error("modules.read_failed", { orgId }, err);
    return new Set(MODULE_KEYS);
  }
}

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

/** For timers / jobs without a request (no session, no routed org). */
export async function getOrgModulesSystem(orgId: string): Promise<ReadonlySet<ModuleKey>> {
  return readModulesFailOpen(orgId, () =>
    dbSystem
      .select({ moduleKey: organizationModules.moduleKey, isEnabled: organizationModules.isEnabled })
      .from(organizationModules)
      .where(eq(organizationModules.organizationId, orgId)),
  );
}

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
