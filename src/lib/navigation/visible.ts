/**
 * Sidebar item visibility (RM-23): permission (UI hint only — the server still enforces) AND the
 * organization's enabled modules. Pure, so the sidebar and tests share one rule.
 * A disabled module hides its items for everyone, super-admin ("*") included.
 */
import { isPathEnabled, type ModuleKey } from "@/lib/modules/registry";
import { allNavItems, type NavItem } from "./nav-config";

export function canSeeNavItem(item: NavItem, perms: readonly string[], modules: ReadonlySet<ModuleKey>): boolean {
  if (!isPathEnabled(item.href.split("?")[0], modules)) return false;
  if (perms.includes("*")) return true;
  if (item.anyPermission) return item.anyPermission.some((p) => perms.includes(p));
  if (item.permission) return perms.includes(item.permission);
  return true;
}

/** The visible subset of `items` (default: every nav item, settings included), order kept. */
export function visibleNavItems(
  perms: readonly string[],
  modules: ReadonlySet<ModuleKey>,
  items: readonly NavItem[] = allNavItems,
): NavItem[] {
  return items.filter((item) => canSeeNavItem(item, perms, modules));
}
