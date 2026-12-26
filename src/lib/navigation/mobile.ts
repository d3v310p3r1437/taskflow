/**
 * Phone navigation (PWA plan, stage 1): what the bottom bar, the «＋» sheet and the back button show.
 * Pure; visibility is the sidebar's own rule (permission AND enabled module).
 */
import { CalendarDays, CheckSquare, Clock, HardHat, ListChecks, Mail, Megaphone, MessageSquare, Plane, ScanLine, Wrench } from "lucide-react";
import type { ModuleKey } from "@/lib/modules/registry";
import { buildBreadcrumbs } from "./breadcrumbs";
import { allNavItems, type NavItem } from "./nav-config";
import { canSeeNavItem } from "./visible";

/** The two free places of the bar, best first: a switched-off module gives its place to the next one. */
const TAB_CANDIDATES: NavItem[] = [
  { href: "/tasks",         label: "Даалгавар", icon: CheckSquare },
  { href: "/chat",          label: "Чат",       icon: MessageSquare },
  { href: "/attendance",    label: "Ирц",       icon: Clock },
  { href: "/announcements", label: "Зарлал",    icon: Megaphone },
  { href: "/leave",         label: "Амралт",    icon: CalendarDays },
];
export const mobileTabs = (perms: readonly string[], modules: ReadonlySet<ModuleKey>): NavItem[] =>
  TAB_CANDIDATES.filter((i) => canSeeNavItem(i, perms, modules)).slice(0, 2);

/** Needs the camera: shown only where the browser gives one. */
export const SCAN_HREF = "/attendance/scan";
/** Things any employee starts from a phone. */
const QUICK_ACTIONS: NavItem[] = [
  { href: SCAN_HREF,                  label: "Ирц уншуулах",        icon: ScanLine },
  { href: "/leave?tab=my&new=1",           label: "Амралт хүсэх",        icon: CalendarDays },
  { href: "/trips/new",               label: "Томилолт хүсэх",      icon: Plane },
  { href: "/safety/new",              label: "Зөрчил, осол мэдээлэх", icon: HardHat },
  { href: "/safety/inspections/new",  label: "ХАБЭА-н үзлэг хийх",  icon: ListChecks, anyPermission: ["hse:inspect", "hse:manage", "hse:manage:unit"] },
  { href: "/requests/new",            label: "Үйлчилгээ хүсэх",     icon: Wrench },
  { href: "/attendance/corrections",  label: "Ирц засуулах",        icon: Clock },
  { href: "/letters",                 label: "Албан захидал",       icon: Mail },
  { href: "/tasks/new",               label: "Даалгавар өгөх",      icon: CheckSquare, permission: "tasks:assign" },
];
export const quickActions = (perms: readonly string[], modules: ReadonlySet<ModuleKey>): NavItem[] =>
  QUICK_ACTIONS.filter((i) => canSeeNavItem(i, perms, modules));

/** Tests and games: a stray tap on the bar must not throw the person out of a running attempt. */
export const isImmersivePath = (pathname: string): boolean =>
  /^\/quiz\/(practice\/)?[^/]+\/take$/.test(pathname) || /^\/quiz\/live\/[^/]+$/.test(pathname) || /^\/(crossword|wordsearch)\/[^/]+\/play$/.test(pathname);

const TOP_LEVEL = new Set(allNavItems.map((i) => i.href));
/**
 * Where «Буцах» goes: the parent page, not the previous one (after a form is saved, "previous" is the
 * form again). null on pages opened from the menu.
 */
export function mobileBackHref(pathname: string): string | null {
  if (TOP_LEVEL.has(pathname)) return null;
  const parent = buildBreadcrumbs(pathname).filter((c) => c.href).at(-1)?.href;
  return parent ?? "/dashboard";
}

/** Menu search: every word must appear in the label, any case. */
export function matchesNavSearch(label: string, query: string): boolean {
  const text = label.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => text.includes(w));
}
