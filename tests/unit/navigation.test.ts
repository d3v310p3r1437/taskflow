import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { activeNavHref } from "@/lib/navigation/active";
import { buildBreadcrumbs } from "@/lib/navigation/breadcrumbs";
import { allNavItems } from "@/lib/navigation/nav-config";
import { NAV_REDIRECTS } from "@/lib/navigation/redirects";
import { resolveTab, tabHref } from "@/lib/navigation/tabs";
import { visibleNavItems } from "@/lib/navigation/visible";
import { MODULE_KEYS, type ModuleKey } from "@/lib/modules/registry";

/** Page routes from the filesystem, route groups stripped ("/hr/[id]"). */
function pageRoutes(): string[] {
  const out: string[] = [];
  (function walk(dir: string) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === "page.tsx") {
        const rel = path.relative("src/app", dir).split(path.sep).filter((s) => !/^\(.*\)$/.test(s)).join("/");
        out.push("/" + rel);
      }
    }
  })("src/app");
  return out;
}
const PAGES = pageRoutes();
const isPage = (p: string) => {
  const parts = p.split("?")[0].split("/").filter(Boolean);
  return PAGES.some((r) => {
    const rp = r.split("/").filter(Boolean);
    return rp.length === parts.length && rp.every((s, i) => s.startsWith("[") || s === parts[i] || parts[i].startsWith(":"));
  });
};

describe("activeNavHref", () => {
  const hrefs = ["/hr", "/hr/new", "/leave", "/quiz", "/settings"];
  it("most specific prefix wins", () => {
    expect(activeNavHref("/hr/new", hrefs)).toBe("/hr/new");
    expect(activeNavHref("/hr/123/edit", hrefs)).toBe("/hr");
    expect(activeNavHref("/quiz/report", hrefs)).toBe("/quiz");
  });
  it("respects segment boundaries and no-match", () => {
    expect(activeNavHref("/hrx", hrefs)).toBeNull();
    expect(activeNavHref("/feed", hrefs)).toBeNull();
  });
});

describe("buildBreadcrumbs", () => {
  it("nav labels, ids and generic segments; last crumb has no link", () => {
    const c = buildBreadcrumbs("/hr/0b5f3c3e-1111-4222-8333-944444444444/edit");
    expect(c.map((x) => x.label)).toEqual(["Хүний нөөц", "Дэлгэрэнгүй", "Засах"]);
    expect(c[0].href).toBe("/hr");
    expect(c[2].href).toBeUndefined();
  });
  it("skips segments that are not pages", () => {
    expect(buildBreadcrumbs("/quiz/attempts/0b5f3c3e-1111-4222-8333-944444444444").map((x) => x.label)).toEqual(["Миний тест", "Дэлгэрэнгүй"]);
  });
});

describe("tabs", () => {
  const tabs = [{ key: "a", label: "A" }, { key: "b", label: "B", visible: false }, { key: "c", label: "C" }] as const;
  it("hidden or unknown tab falls back", () => {
    expect(resolveTab("b", tabs)).toBe("a");
    expect(resolveTab("zzz", tabs, "c")).toBe("c");
    expect(resolveTab("c", tabs)).toBe("c");
  });
  it("tabHref keeps other params", () => {
    expect(tabHref("/x", "c", { from: "2026-01-01" })).toBe("/x?from=2026-01-01&tab=c");
  });
});

describe("navigation integrity", () => {
  it("every sidebar link points to an existing page", () => {
    expect(allNavItems.map((i) => i.href).filter((h) => !isPage(h))).toEqual([]);
  });
  it("every redirect lands on a page, and its source no longer has one", () => {
    for (const r of NAV_REDIRECTS) {
      expect(isPage(r.destination), `${r.source} → ${r.destination}`).toBe(true);
      expect(PAGES.includes(r.source), `${r.source} still has a page.tsx`).toBe(false);
    }
  });
  it("redirect sources are unique", () => {
    const s = NAV_REDIRECTS.map((r) => r.source);
    expect(new Set(s).size).toBe(s.length);
  });
});

describe("visibleNavItems (RM-23)", () => {
  const all: ReadonlySet<ModuleKey> = new Set(MODULE_KEYS);
  const without = (...off: ModuleKey[]): ReadonlySet<ModuleKey> => new Set(MODULE_KEYS.filter((k) => !off.includes(k)));
  const hrefs = (perms: string[], modules: ReadonlySet<ModuleKey>) => visibleNavItems(perms, modules).map((i) => i.href);

  it("all modules on: same as the permission-only filter", () => {
    expect(hrefs(["*"], all)).toEqual(allNavItems.map((i) => i.href));
    expect(hrefs([], all)).toContain("/chat");
    expect(hrefs([], all)).not.toContain("/users");
    expect(hrefs(["users:list"], all)).toContain("/users");
  });
  it("a disabled module's items are hidden, also for a super-admin", () => {
    for (const perms of [["*"], ["quiz:manage"]]) {
      const h = hrefs(perms, without("chat", "quiz"));
      expect(h).not.toContain("/chat");
      expect(h).not.toContain("/quiz");
      expect(h).not.toContain("/quiz/manage");
      expect(h).toContain("/dashboard");
    }
  });
  it("shared /quiz/report stays while crossword is on", () => {
    expect(hrefs(["crossword:manage"], without("quiz"))).toContain("/quiz/report");
    expect(hrefs(["crossword:manage"], without("quiz", "crossword", "wordsearch"))).not.toContain("/quiz/report");
  });
  it("core items (/settings, /my-profile, /dashboard) always visible", () => {
    const none: ReadonlySet<ModuleKey> = new Set();
    for (const h of ["/settings", "/my-profile", "/dashboard"]) expect(hrefs([], none)).toContain(h);
  });
  it("filters a given item list (sidebar groups)", () => {
    const items = allNavItems.filter((i) => i.href === "/chat" || i.href === "/feed");
    expect(visibleNavItems([], without("chat"), items).map((i) => i.href)).toEqual(["/feed"]);
  });
});
