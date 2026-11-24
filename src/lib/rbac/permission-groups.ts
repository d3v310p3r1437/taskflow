/**
 * Role-editor model (RBAC_PROPOSAL Г, PHASE6 6.4) — pure, shared by the UI and tests.
 * - groups permissions by catalog module with Mongolian labels;
 * - pairs `x` with `x:unit` into one «Бүх байгууллага / Өөрийн нэгж» choice;
 * - computes keys that come along with a selection: catalog `implies` (UI hint) plus the
 *   `<prefix>:list` rule that setRolePermissions enforces on the server.
 */
import { PERMISSION_BY_KEY, PERMISSION_MODULES, isPlatformPermission, type PermissionDef } from "./catalog";

export interface PermissionRef {
  id: string;
  key: string;
  description: string | null;
}

export type PermissionRow =
  | { kind: "single"; perm: PermissionRef }
  | { kind: "scoped"; org: PermissionRef | null; unit: PermissionRef };

export interface PermissionGroup {
  module: string;
  label: string;
  rows: PermissionRow[];
}

export const UNIT_SUFFIX = ":unit";

export function permissionMeta(key: string): { label: string; dangerous: boolean; platform: boolean; def?: PermissionDef } {
  const def = PERMISSION_BY_KEY.get(key);
  return { label: def?.label ?? key, dangerous: !!def?.dangerous, platform: isPlatformPermission(key), def };
}

export function groupPermissions(perms: readonly PermissionRef[]): PermissionGroup[] {
  const byKey = new Map(perms.map((p) => [p.key, p]));
  const order = Object.keys(PERMISSION_MODULES);
  const groups = new Map<string, PermissionRow[]>();
  const add = (mod: string, row: PermissionRow) => {
    if (!groups.has(mod)) groups.set(mod, []);
    groups.get(mod)!.push(row);
  };

  for (const p of perms) {
    const mod = PERMISSION_BY_KEY.get(p.key)?.module ?? "system";
    if (p.key.endsWith(UNIT_SUFFIX)) {
      const base = byKey.get(p.key.slice(0, -UNIT_SUFFIX.length)) ?? null;
      if (!base) add(mod, { kind: "scoped", org: null, unit: p });
      continue; // paired rows are emitted from the base key
    }
    const unit = byKey.get(p.key + UNIT_SUFFIX);
    add(mod, unit ? { kind: "scoped", org: p, unit } : { kind: "single", perm: p });
  }

  return [...groups.entries()]
    .sort(([a], [b]) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999))
    .map(([module, rows]) => ({ module, label: PERMISSION_MODULES[module] ?? "Бусад", rows }));
}

/**
 * Keys another selected key needs — locked on in the editor, whether or not they were also picked by hand
 * (otherwise unticking them would silently do nothing).
 */
export function requiredKeys(selected: ReadonlySet<string>, available: ReadonlySet<string>): Set<string> {
  const forced = new Set<string>();
  const seen = new Set<string>();
  const queue = [...selected];
  while (queue.length) {
    const key = queue.pop()!;
    if (seen.has(key)) continue;
    seen.add(key);
    const needs = [...(PERMISSION_BY_KEY.get(key)?.implies ?? [])];
    const prefix = key.split(":")[0];
    if (prefix && key !== `${prefix}:list`) needs.push(`${prefix}:list`); // server rule (setRolePermissions)
    for (const n of needs) {
      if (n === key || !available.has(n)) continue;
      forced.add(n);
      queue.push(n);
    }
  }
  return forced;
}

/** Scope choice for a paired row: none / own unit / whole organization. */
export type ScopeChoice = "none" | "unit" | "org";

export function scopeOf(row: Extract<PermissionRow, { kind: "scoped" }>, selected: ReadonlySet<string>): ScopeChoice {
  if (row.org && selected.has(row.org.key)) return "org";
  if (selected.has(row.unit.key)) return "unit";
  return "none";
}

export function applyScope(
  row: Extract<PermissionRow, { kind: "scoped" }>,
  choice: ScopeChoice,
  selected: ReadonlySet<string>,
): Set<string> {
  const next = new Set(selected);
  if (row.org) next.delete(row.org.key);
  next.delete(row.unit.key);
  if (choice === "org" && row.org) next.add(row.org.key);
  if (choice === "unit") next.add(row.unit.key);
  return next;
}
