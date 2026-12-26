/**
 * Automatic breadcrumbs from the URL (PHASE6 6.0 / NV-05). Labels come from the sidebar config, a small
 * map for pages outside the sidebar, and generic segment names; ids become «Дэлгэрэнгүй».
 * Segments with no known label are skipped (they are usually not pages, e.g. "/quiz/attempts").
 */
import { allNavItems } from "./nav-config";

export interface Crumb {
  label: string;
  href?: string;
}

/** Pages that are not in the sidebar but appear as a parent crumb. */
const ROUTE_LABELS: Record<string, string> = {
  "/quiz/practice": "Дадлага",
  "/quiz/live": "Тэмцээн",
  // parents of the create/edit forms; the crumb links straight to the /units tab (no redirect hop)
  "/units/types": "Нэгжийн төрөл",
  "/positions": "Албан тушаал",
  "/settings/evaluation": "Үнэлгээний тохиргоо",
  "/settings/badges": "Цол",
  "/settings/values": "Үнэт зүйлс",
  "/settings/safety": "ХАБЭА заавар",
  "/settings/vision": "Алсын хараа",
  "/settings/competencies": "Ур чадвар",
  "/my-schedule": "Миний хуваарь",
  "/notifications/settings": "Утасны мэдэгдэл",
  "/attendance/scan": "Ирц уншуулах",
  "/install": "Утсандаа суулгах",
  "/safety/checklists": "Хяналтын хуудас",
};

/** Parent pages that now live as a tab elsewhere — link there directly. */
const CRUMB_HREF: Record<string, string> = {
  "/units/types": "/units?tab=types",
  "/positions": "/units?tab=positions",
};

const SEGMENT_LABELS: Record<string, string> = {
  new: "Шинэ",
  edit: "Засах",
  report: "Тайлан",
  manage: "Удирдах",
  result: "Үр дүн",
  take: "Өгөх",
  play: "Тоглох",
};

const ID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;

export function buildBreadcrumbs(pathname: string, navLabels: ReadonlyMap<string, string> = NAV_LABELS): Crumb[] {
  const segments = pathname.split("?")[0].split("/").filter(Boolean);
  const crumbs: Crumb[] = [];
  for (let i = 0; i < segments.length; i++) {
    const path = "/" + segments.slice(0, i + 1).join("/");
    const seg = segments[i];
    const label = navLabels.get(path) ?? ROUTE_LABELS[path] ?? (ID.test(seg) ? "Дэлгэрэнгүй" : SEGMENT_LABELS[seg]);
    if (!label) continue;
    crumbs.push({ label, href: CRUMB_HREF[path] ?? path });
  }
  if (crumbs.length) delete crumbs[crumbs.length - 1].href; // current page is not a link
  return crumbs;
}

const NAV_LABELS: ReadonlyMap<string, string> = new Map(
  allNavItems.filter((i) => !i.href.includes("?")).map((i) => [i.href, i.label]),
);
