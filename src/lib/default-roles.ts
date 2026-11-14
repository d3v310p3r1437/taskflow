import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import { permissions, roles, rolePermissions } from "@/db/schema";
import { QUIZ_TAKE_PERM, QUIZ_TAKER_ROLE_NAME } from "@/lib/quiz-taker-guard";

const ORG_ADMIN_PERMISSION_KEYS = [
  "organizations:list", "organizations:update",
  "units:list", "units:create", "units:update", "units:toggle",
  "unit-types:list", "unit-types:create", "unit-types:update",
  "users:list", "users:create", "users:update", "users:toggle",
  "positions:list", "positions:create", "positions:update", "positions:delete",
  "roles:list", "roles:create", "roles:update",
  "hr:read", "hr:write", "hr:read-sensitive",
  "meetings:list", "meetings:create", "meetings:update",
  "evaluation-config:read", "evaluation-config:update",
  "announcement:manage",
  "safety:manage",
  "audit:read",
  "feed:moderate",
  "values:manage",
  "quiz:manage",
  "crossword:manage",
  "wordsearch:manage",
  "survey:manage",
  "review:manage",
  "kpi:manage",
  "okr:manage",
  "badge:manage",
  // EVAL-007: parity across seed / backfill / default roles
  "tasks:assign", "leave:manage", "meeting:manage", "meeting:evaluate", "evaluation:manage", "schedule:manage", "files:manage",
];

const HR_PERMISSION_KEYS = ["hr:read", "hr:write", "employee:read-own"];

// Зориулалтын "Тест өгөгч" role — ЗӨВХӨН тест өгөх эрх. Org-admin/бусад role-д
// quiz:take олгогдохгүй (тусдаа, зорилготой). Хэрэглэгчийг энэ role-той болгоход л
// систем зөвхөн /quiz руу хумигдана (src/lib/quiz-taker-guard.ts).
const QUIZ_TAKER_PERMISSION_KEYS = [QUIZ_TAKE_PERM];

async function ensureRoleWithPerms(
  tx: OrgTx,
  orgId: string,
  name: string,
  description: string,
  permKeys: string[],
  permMap: Record<string, string>,
): Promise<string> {
  let [existing] = await tx
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.organizationId, orgId), eq(roles.name, name)))
    .limit(1);

  if (!existing) {
    [existing] = await tx
      .insert(roles)
      .values({ organizationId: orgId, name, description, isSystem: false })
      .returning({ id: roles.id });
  }

  const roleId = existing.id;

  const existingPerms = await tx
    .select({ permissionId: rolePermissions.permissionId })
    .from(rolePermissions)
    .where(eq(rolePermissions.roleId, roleId));
  const existingSet = new Set(existingPerms.map((r) => r.permissionId));

  const missing = permKeys
    .map((k) => permMap[k])
    .filter((id): id is string => !!id && !existingSet.has(id));

  if (missing.length > 0) {
    await tx.insert(rolePermissions).values(missing.map((permissionId) => ({ roleId, permissionId })));
  }

  return roleId;
}

/**
 * Idempotent — safe to call multiple times. Creates org-admin and HR roles
 * for the given org if they don't exist, then ensures their permissions are complete.
 */
export async function createDefaultRolesForOrg(orgId: string): Promise<void> {
  const allPerms = await db.select().from(permissions);
  const permMap = Object.fromEntries(allPerms.map((p) => [p.key, p.id]));

  // RLS: roles are written in the new organization's context (sequential — one tx connection).
  await withOrg(orgId, async (tx) => {
    await ensureRoleWithPerms(tx, orgId, "org-admin", "Байгууллагын администратор", ORG_ADMIN_PERMISSION_KEYS, permMap);
    await ensureRoleWithPerms(tx, orgId, "Хүний нөөцийн ажилтан", "Хүний нөөцийн модулийн бүрэн эрх", HR_PERMISSION_KEYS, permMap);
    await ensureRoleWithPerms(tx, orgId, QUIZ_TAKER_ROLE_NAME, "Зөвхөн өөрт оногдсон тест өгөх (системийн бусад хэсэгт хандахгүй)", QUIZ_TAKER_PERMISSION_KEYS, permMap);
  });
}

export { ORG_ADMIN_PERMISSION_KEYS, HR_PERMISSION_KEYS, QUIZ_TAKER_PERMISSION_KEYS };
