import { eq } from "drizzle-orm";
import { dbSystem } from "@/db";
import { organizationModules } from "@/db/schema/organization-modules";
import { log } from "@/lib/log";
import { MODULE_KEYS, type ModuleKey } from "./registry";

/**
 * RM-23 module state — the parts usable OUTSIDE a request (timers, after() jobs): no session,
 * no routed `db`, no rbac import (tests/unit/rls-outside-request.test.ts walks this file's imports).
 * Request code imports `./state` (which re-exports these).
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

/** For timers / jobs without a request (no session, no routed org). */
export async function getOrgModulesSystem(orgId: string): Promise<ReadonlySet<ModuleKey>> {
  return readModulesFailOpen(orgId, () =>
    dbSystem
      .select({ moduleKey: organizationModules.moduleKey, isEnabled: organizationModules.isEnabled })
      .from(organizationModules)
      .where(eq(organizationModules.organizationId, orgId)),
  );
}
