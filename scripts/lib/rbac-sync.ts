/**
 * Catalog → database sync for permissions and default roles (RBAC_PROPOSAL Б, phase 4.1).
 * `planRbacSync` only reads; `applyRbacSync` executes a plan in one transaction. Idempotent:
 * a second run plans nothing. Used by scripts/backfill-permissions.ts, scripts/seed.ts and the
 * read-only report scripts/dry-run/rbac-catalog-sync.ts.
 *
 * Rules
 *  1. permissions: insert catalog keys that are missing; refresh changed descriptions.
 *  2. one-off transition grants (TRANSITIONS), applied ONLY in the run that creates the key (so an
 *     admin can later remove it from a role without the next sync re-adding it): Q-21 explicit
 *     keys ← organizations:update, D-17 files:admin → org-admin, D-28 module scopes ← hr:read(:unit).
 *  3. default roles (catalog DEFAULT_ROLES) exist in every organization; a role created now gets
 *     its keys, an existing org-admin is topped up with missing keys (nothing removed); other
 *     existing default roles are not touched (the organization may have customised them).
 *  4. the system super-admin role holds every catalog key.
 *  5. retired keys: their role_permissions rows and permission rows are deleted.
 * Connection: owner role (bypasses RLS) — a maintenance script, never app code.
 */
import type postgres from "postgres";
import {
  DEFAULT_ROLES, ORG_ADMIN_ROLE_NAME, PERMISSIONS, RETIRED_PERMISSION_KEYS,
} from "../../src/lib/rbac/catalog";

type Sql = postgres.Sql;

/**
 * One-off grants for a key created by this run: to every role holding `from` (the permission whose
 * meaning it takes over, so access is unchanged), or to every org-admin role.
 */
const TRANSITIONS: Record<string, { from?: string; orgAdmin?: true; reason: string }> = {
  // Q-21: explicit keys replacing the organizations:update marker
  "compliance:exempt": { from: "organizations:update", reason: "Q-21: organizations:update тэмдгийг орлох" },
  "tasks:assign:org":  { from: "organizations:update", reason: "Q-21: organizations:update тэмдгийг орлох" },
  "vision:manage":     { from: "organizations:update", reason: "Q-21: organizations:update тэмдгийг орлох" },
  // D-17
  "files:admin":       { orgAdmin: true, reason: "D-17: org-admin-д файлын админ" },
  // D-28 (Б): module scopes that used to be borrowed from HR permissions
  "leave:read":          { from: "hr:read",      reason: "D-28: hr:read-ээс зээлсэн хүрээг орлох" },
  "children:read":       { from: "hr:read",      reason: "D-28: hr:read-ээс зээлсэн хүрээг орлох" },
  "briefing:report":     { from: "hr:read",      reason: "D-28: hr:read-ээс зээлсэн хүрээг орлох" },
  "kpi:read":            { from: "hr:read",      reason: "D-28: hr:read-ээс зээлсэн хүрээг орлох" },
  "kpi:read:unit":       { from: "hr:read:unit", reason: "D-28: hr:read:unit-ээс зээлсэн хүрээг орлох" },
  "quiz:report":         { from: "hr:read",      reason: "D-28: hr:read-ээс зээлсэн хүрээг орлох" },
  "quiz:report:unit":    { from: "hr:read:unit", reason: "D-28: hr:read:unit-ээс зээлсэн хүрээг орлох" },
  "request:report":      { from: "hr:read",      reason: "D-28: hr:read-ээс зээлсэн хүрээг орлох" },
  "request:report:unit": { from: "hr:read:unit", reason: "D-28: hr:read:unit-ээс зээлсэн хүрээг орлох" },
  // 4.6c: OKR report scope, formerly borrowed from hr:read
  "okr:read":            { from: "hr:read",      reason: "D-28: hr:read-ээс зээлсэн хүрээг орлох (OKR тайлан)" },
  "okr:read:unit":       { from: "hr:read:unit", reason: "D-28: hr:read:unit-ээс зээлсэн хүрээг орлох (OKR тайлан)" },
  // 4.8 / D-29: unit-scoped announcements for unit leadership (roles holding hr:read:unit)
  "announcement:manage:unit": { from: "hr:read:unit", reason: "D-29: нэгжийн удирдлагад өөрийн нэгжийн зарлал" },
};

export type RbacSyncPlan = {
  insertPermissions: { key: string; description: string }[];
  updateDescriptions: { key: string; from: string; to: string }[];
  createRoles: { organizationId: string; orgName: string; name: string; description: string }[];
  /** role → keys to add; roleId null = a role created by this plan (createRoles). */
  grants: { roleId: string | null; organizationId: string | null; orgName: string; roleName: string; keys: string[]; reason: string }[];
  retire: { key: string; rolePermissionRows: number; roles: string[] }[];
};

export async function planRbacSync(sql: Sql): Promise<RbacSyncPlan> {
  const perms = await sql<{ id: string; key: string; description: string | null }[]>`select id, key, description from permissions`;
  const byKey = new Map(perms.map((p) => [p.key, p]));
  const orgs = await sql<{ id: string; name: string }[]>`select id, name from organizations order by name`;
  const roles = await sql<{ id: string; name: string; organization_id: string | null; is_system: boolean }[]>`
    select id, name, organization_id, is_system from roles`;
  const rp = await sql<{ role_id: string; key: string }[]>`
    select rp.role_id, p.key from role_permissions rp join permissions p on p.id = rp.permission_id`;
  const roleKeys = new Map<string, Set<string>>();
  for (const r of rp) (roleKeys.get(r.role_id) ?? roleKeys.set(r.role_id, new Set()).get(r.role_id)!).add(r.key);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));

  const plan: RbacSyncPlan = { insertPermissions: [], updateDescriptions: [], createRoles: [], grants: [], retire: [] };

  for (const p of PERMISSIONS) {
    const cur = byKey.get(p.key);
    if (!cur) plan.insertPermissions.push({ key: p.key, description: p.description });
    else if (cur.description !== p.description) plan.updateDescriptions.push({ key: p.key, from: cur.description ?? "", to: p.description });
  }
  const created = new Set(plan.insertPermissions.map((p) => p.key));

  // Pending grants per existing role, merged so each role appears once per reason
  const addGrant = (roleId: string | null, organizationId: string | null, roleName: string, keys: string[], reason: string) => {
    const have = roleId ? roleKeys.get(roleId) ?? new Set<string>() : new Set<string>();
    const missing = keys.filter((k) => !have.has(k));
    if (missing.length === 0) return;
    plan.grants.push({ roleId, organizationId, orgName: organizationId ? orgName.get(organizationId) ?? "?" : "(систем)", roleName, keys: missing, reason });
  };

  // 2. transition grants (only for keys created by this run), grouped per role and reason
  for (const r of roles) {
    if (r.is_system) continue;
    const byReason = new Map<string, string[]>();
    for (const [key, t] of Object.entries(TRANSITIONS)) {
      if (!created.has(key)) continue;
      const applies = (t.from && roleKeys.get(r.id)?.has(t.from)) || (t.orgAdmin && r.name === ORG_ADMIN_ROLE_NAME);
      if (applies) byReason.set(t.reason, [...(byReason.get(t.reason) ?? []), key]);
    }
    for (const [reason, keys] of byReason) addGrant(r.id, r.organization_id, r.name, keys, reason);
  }

  // 3. default roles in every organization
  for (const org of orgs) {
    for (const def of DEFAULT_ROLES) {
      const role = roles.find((r) => r.organization_id === org.id && r.name === def.name);
      if (!role) {
        plan.createRoles.push({ organizationId: org.id, orgName: org.name, name: def.name, description: def.description });
        addGrant(null, org.id, def.name, [...def.keys], "анхдагч дүр (шинэ)");
      } else if (def.name === ORG_ADMIN_ROLE_NAME) {
        // Existing org-admin roles are topped up every run (EVAL-007 parity, as the old backfill did).
        // Other existing default roles are left as the organization edited them.
        const planned = new Set(plan.grants.filter((g) => g.roleId === role.id).flatMap((g) => g.keys));
        addGrant(role.id, org.id, def.name, def.keys.filter((k) => !planned.has(k)), "анхдагч дүрийн эрх");
      }
    }
  }

  // 4. super-admin
  const superAdmin = roles.find((r) => r.is_system && r.name === "super-admin" && r.organization_id === null);
  if (superAdmin) addGrant(superAdmin.id, null, "super-admin", PERMISSIONS.map((p) => p.key), "super-admin бүх эрх");

  // 5. retired keys
  for (const key of RETIRED_PERMISSION_KEYS) {
    if (!byKey.has(key)) continue;
    const holders = rp.filter((r) => r.key === key).map((r) => r.role_id);
    plan.retire.push({
      key,
      rolePermissionRows: holders.length,
      roles: holders.map((id) => {
        const r = roles.find((x) => x.id === id);
        return `${r?.name ?? id}${r?.organization_id ? ` (${orgName.get(r.organization_id)})` : ""}`;
      }),
    });
  }

  return plan;
}

export function isEmptyPlan(p: RbacSyncPlan): boolean {
  return !p.insertPermissions.length && !p.updateDescriptions.length && !p.createRoles.length && !p.grants.length && !p.retire.length;
}

export function formatPlan(p: RbacSyncPlan): string {
  const out: string[] = [];
  out.push(`1. Шинэ эрх (${p.insertPermissions.length}): ${p.insertPermissions.map((x) => x.key).join(", ") || "—"}`);
  out.push(`   Тайлбар шинэчлэх (${p.updateDescriptions.length}):`);
  for (const d of p.updateDescriptions) out.push(`     ${d.key}: "${d.from}" → "${d.to}"`);
  out.push(`2. Шинэ дүр (${p.createRoles.length}):`);
  for (const r of p.createRoles) out.push(`     ${r.orgName}: «${r.name}»`);
  out.push(`3. Дүрд эрх нэмэх (${p.grants.length} дүр, ${p.grants.reduce((a, g) => a + g.keys.length, 0)} мөр):`);
  for (const g of p.grants) out.push(`     ${g.orgName} / «${g.roleName}» +${g.keys.length} [${g.reason}]: ${g.keys.join(", ")}`);
  out.push(`4. Хасах эрх (${p.retire.length}):`);
  for (const r of p.retire) out.push(`     ${r.key}: ${r.rolePermissionRows} role_permissions мөр — ${r.roles.join("; ") || "эзэмшигчгүй"}`);
  return out.join("\n");
}

export async function applyRbacSync(sql: Sql, plan: RbacSyncPlan): Promise<void> {
  await sql.begin(async (tx) => {
    for (const p of plan.insertPermissions) {
      await tx`insert into permissions (key, description) values (${p.key}, ${p.description}) on conflict (key) do nothing`;
    }
    for (const d of plan.updateDescriptions) {
      await tx`update permissions set description = ${d.to} where key = ${d.key}`;
    }
    const newRoleIds = new Map<string, string>(); // `${orgId}|${name}` → id
    for (const r of plan.createRoles) {
      const [row] = await tx<{ id: string }[]>`
        insert into roles (organization_id, name, description, is_system)
        values (${r.organizationId}, ${r.name}, ${r.description}, false) returning id`;
      newRoleIds.set(`${r.organizationId}|${r.name}`, row.id);
    }
    for (const g of plan.grants) {
      const roleId = g.roleId ?? newRoleIds.get(`${g.organizationId}|${g.roleName}`);
      if (!roleId) throw new Error(`role not found for grant: ${g.orgName}/${g.roleName}`);
      await tx`
        insert into role_permissions (role_id, permission_id)
        select ${roleId}, p.id from permissions p where p.key in ${tx(g.keys)}
        on conflict do nothing`;
    }
    for (const r of plan.retire) {
      await tx`delete from role_permissions where permission_id in (select id from permissions where key = ${r.key})`;
      await tx`delete from permissions where key = ${r.key}`;
    }
  });
}
