"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { organizationModules } from "@/db/schema/organization-modules";
import { withOrg } from "@/db/with-org";
import { requirePermission, requireSession, isSuperAdmin, getSessionOrgId, AuthError } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { MODULES, MODULE_BY_KEY, type ModuleKey, type ModuleGroup } from "@/lib/modules/registry";
import { OPEN_ITEM_COUNTERS, type OpenItem } from "@/lib/modules/open-items";
import { setModuleSchema, orgIdInputSchema, openItemsInputSchema } from "@/lib/validators/organization-modules";
import type { z } from "zod";
import { actionErrorMessage, logActionError, zodFieldErrors, type ActionResult } from "./types";

export type OrganizationModuleView = {
  key: ModuleKey;
  label: string;
  group: ModuleGroup;
  enabled: boolean;
  updatedAt: string | null;
};

/** Super-admin only (platform permission + explicit super-admin check, like toggleOrganizationActive). */
async function requireModuleAdmin() {
  const session = await requirePermission("organizations:modules");
  if (!(await isSuperAdmin(session.user.id))) {
    throw new AuthError("FORBIDDEN", "Модулийг зөвхөн супер админ тохируулна.");
  }
  return session;
}

/** Reads the rows of ONE organization directly (not the per-request cached getOrgModules: stale after a write). */
async function readViews(orgId: string): Promise<OrganizationModuleView[]> {
  const rows = await withOrg(orgId, (tx) =>
    tx
      .select({
        moduleKey: organizationModules.moduleKey,
        isEnabled: organizationModules.isEnabled,
        updatedAt: organizationModules.updatedAt,
      })
      .from(organizationModules)
      .where(eq(organizationModules.organizationId, orgId)),
  );
  const byKey = new Map(rows.map((r) => [r.moduleKey, r]));
  return MODULES.map((def) => {
    const row = byKey.get(def.key);
    return {
      key: def.key,
      label: def.label,
      group: def.group,
      enabled: row ? row.isEnabled : true, // no row = enabled
      updatedAt: row ? row.updatedAt.toISOString() : null,
    };
  });
}

async function orgExists(orgId: string): Promise<{ id: string; name: string } | null> {
  const [org] = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  return org ?? null;
}

/** Super-admin: the module switches of any organization. */
export async function getOrganizationModules(input: z.input<typeof orgIdInputSchema>): Promise<OrganizationModuleView[]> {
  await requireModuleAdmin();
  const parsed = orgIdInputSchema.parse(input);
  if (!(await orgExists(parsed.id))) return [];
  return readViews(parsed.id);
}

/** What a switch-off freezes (for the confirm dialog). Modules without a counter → []. */
export async function getModuleOpenItems(input: z.input<typeof openItemsInputSchema>): Promise<OpenItem[]> {
  await requireModuleAdmin();
  const parsed = openItemsInputSchema.parse(input);
  const counter = OPEN_ITEM_COUNTERS[parsed.moduleKey];
  if (!counter) return [];
  const items = await withOrg(parsed.id, (tx) => counter(tx, parsed.id));
  return items.filter((i) => i.count > 0);
}

export async function setOrganizationModule(input: z.input<typeof setModuleSchema>): Promise<ActionResult> {
  try {
    const parsed = setModuleSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const session = await requireModuleAdmin();
    const { organizationId, moduleKey, enabled } = parsed.data;

    const org = await orgExists(organizationId);
    if (!org) return { ok: false, error: "Байгууллага олдсонгүй." };

    await withOrg(organizationId, (tx) =>
      tx
        .insert(organizationModules)
        .values({ organizationId, moduleKey, isEnabled: enabled, changedBy: session.user.id })
        .onConflictDoUpdate({
          target: [organizationModules.organizationId, organizationModules.moduleKey],
          set: { isEnabled: enabled, changedBy: session.user.id, updatedAt: new Date() },
        }),
    );

    const label = MODULE_BY_KEY.get(moduleKey)?.label ?? moduleKey;
    void writeAuditLog({
      organizationId,
      actorUserId: session.user.id,
      actorName:   session.user.name ?? null,
      action:      enabled ? "organization.module.enable" : "organization.module.disable",
      targetType:  "organization",
      targetId:    organizationId,
      targetLabel: org.name,
      summary:     `Модуль «${label}» ${enabled ? "асаагдлаа" : "унтраагдлаа"}`,
      metadata:    { moduleKey },
    });
    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("organization-modules#setOrganizationModule", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

/** Org-admin read-only view (/settings/modules): the caller's own organization. */
export async function getMyOrgModules(): Promise<OrganizationModuleView[]> {
  await requireSession();
  return readViews(await getSessionOrgId());
}
