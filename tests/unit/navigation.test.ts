import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { activeNavHref } from "@/lib/navigation/active";
import { buildBreadcrumbs } from "@/lib/navigation/breadcrumbs";
import { allNavItems } from "@/lib/navigation/nav-config";
import { NAV_REDIRECTS } from "@/lib/navigation/redirects";
import { resolveTab, tabHref } from "@/lib/navigation/tabs";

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
  const hrefs = ["/hr", "/hr/children", "/leave", "/quiz", "/settings"];
  it("most specific prefix wins", () => {
    expect(activeNavHref("/hr/children", hrefs)).toBe("/hr/children");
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
    expect(c.map((x) => x.label)).toEqual(["Ажилчид", "Дэлгэрэнгүй", "Засах"]);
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
