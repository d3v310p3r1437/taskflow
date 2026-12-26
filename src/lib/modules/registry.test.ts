import { describe, it, expect } from "vitest";
import { readdirSync, existsSync } from "node:fs";
import path from "node:path";
import {
  MODULE_KEYS,
  MODULES,
  MODULE_BY_KEY,
  modulesForPath,
  moduleForPermission,
  effectivePermissions,
  isPathEnabled,
  softRequirementWarnings,
  type ModuleKey,
} from "./registry";
import { allNavItems } from "@/lib/navigation/nav-config";
import { PERMISSIONS } from "@/lib/rbac/catalog";

const ROOT = process.cwd();

const CORE_ACTION_FILES = [
  "assignments", "audit", "change-password", "delegations", "employee-change-requests",
  "employee-details", "employee-employment", "employee-extra", "employees", "hr-dashboard",
  "hr-file-upload", "my-profile", "notifications", "push", "org-units", "organization-modules", "organizations", "positions",
  "public-holidays", "roles", "unit-types", "users",
];

const CORE_API_ROUTES = [
  "auth/[...all]", "csp-report", "health", "version", "uploads", "audit-logs/export", "hr/children/export",
];

function walkRoutes(dir: string, base = ""): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walkRoutes(path.join(dir, e.name), rel));
    else if (e.name === "route.ts") out.push(base);
  }
  return out;
}

describe("modulesForPath", () => {
  it("maps module routes, longest prefix wins", () => {
    expect(modulesForPath("/evaluations/360/my")).toEqual(["review360"]);
    expect(modulesForPath("/evaluations")).toEqual(["evaluations"]);
    expect(modulesForPath("/settings/evaluation")).toEqual(["evaluations"]);
  });
  it("returns null for core paths", () => {
    expect(modulesForPath("/settings")).toBeNull();
    expect(modulesForPath("/users")).toBeNull();
    expect(modulesForPath("/hr")).toBeNull();
  });
  it("shared route belongs to three modules", () => {
    expect(modulesForPath("/quiz/report")).toEqual(["quiz", "crossword", "wordsearch"]);
  });
  it("prefix matches only at segment boundary", () => {
    expect(modulesForPath("/quizzes")).toBeNull();
  });
});

describe("moduleForPermission", () => {
  it("maps permission keys", () => {
    expect(moduleForPermission("quiz:manage")).toBe("quiz");
    expect(moduleForPermission("compliance:manage")).toBe("quiz");
    expect(moduleForPermission("okr:manage:unit")).toBe("okr");
    expect(moduleForPermission("hr:read")).toBeNull();
  });
});

describe("effectivePermissions / isPathEnabled", () => {
  it("drops permissions of disabled modules", () => {
    expect(effectivePermissions(["quiz:take", "users:list"], new Set<ModuleKey>())).toEqual(["users:list"]);
    expect(effectivePermissions(["*"], new Set<ModuleKey>())).toEqual(["*"]);
    expect(effectivePermissions(["quiz:take"], new Set<ModuleKey>(["quiz"]))).toEqual(["quiz:take"]);
  });
  it("shared path is open if any owner module is enabled", () => {
    expect(isPathEnabled("/quiz/report", new Set<ModuleKey>(["crossword"]))).toBe(true);
    expect(isPathEnabled("/quiz/report", new Set<ModuleKey>())).toBe(false);
    expect(isPathEnabled("/users", new Set<ModuleKey>())).toBe(true);
  });
});

describe("softRequirementWarnings", () => {
  it("reports missing soft requirements for enabled modules only", () => {
    expect(softRequirementWarnings(new Set<ModuleKey>(["evaluations", "plans"]))).toEqual([
      { module: "evaluations", missing: ["meetings"] },
    ]);
    expect(softRequirementWarnings(new Set<ModuleKey>())).toEqual([]);
  });
});

describe("registry completeness", () => {
  it("has 27 modules, each defined once", () => {
    expect(MODULE_KEYS).toHaveLength(27);
    expect(MODULES.map((m) => m.key).sort()).toEqual([...MODULE_KEYS].sort());
    expect(MODULE_BY_KEY.size).toBe(27);
  });

  it("every server action file belongs to a module or is core", () => {
    const dir = path.join(ROOT, "src/server/actions");
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".ts") && !f.startsWith("types"))
      .map((f) => f.replace(/\.ts$/, ""));
    const known = new Set<string>([...CORE_ACTION_FILES, ...MODULES.flatMap((m) => m.actionFiles)]);
    expect(files.filter((f) => !known.has(f))).toEqual([]);
    for (const f of known) expect(existsSync(path.join(dir, `${f}.ts`)), f).toBe(true);
  });

  it("every api route belongs to a module or is core", () => {
    const routes = walkRoutes(path.join(ROOT, "src/app/api"));
    const known = new Set<string>([...CORE_API_ROUTES, ...MODULES.flatMap((m) => m.apiRoutes)]);
    expect(routes.filter((r) => !known.has(r))).toEqual([]);
    for (const r of known) expect(routes, r).toContain(r);
  });

  it("nav hrefs resolve to registry keys or core", () => {
    for (const item of allNavItems) {
      const mods = modulesForPath(item.href);
      if (mods) for (const k of mods) expect(MODULE_KEYS as readonly string[]).toContain(k);
    }
  });

  it("permission keys resolve to a module key or null", () => {
    for (const p of PERMISSIONS) {
      const k = moduleForPermission(p.key);
      if (k !== null) expect(MODULE_KEYS as readonly string[]).toContain(k);
    }
  });
});
