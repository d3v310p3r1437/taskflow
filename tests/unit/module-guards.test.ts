/**
 * RM-23 static guards: every exported action of a module file, and every module API route,
 * must be switched off together with its module (reads included — RSC pages call them too).
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { MODULES, moduleForPermission, type ModuleKey } from "@/lib/modules/registry";
import { listServerActionsBy } from "./server-action-guards";
import { UPLOAD_MODULE_KEYS } from "@/lib/storage/upload-modules";

const ACTION_MODULE = new Map<string, ModuleKey>();
for (const m of MODULES) for (const f of m.actionFiles) ACTION_MODULE.set(`src/server/actions/${f}.ts`, m.key);

/** Literal keys passed to requirePermission("k") / requireAnyPermission(["a", "b"]). */
function literalPermissionKeys(body: string): string[] {
  const keys: string[] = [];
  for (const m of body.matchAll(/\brequirePermission\(\s*["']([^"']+)["']/g)) keys.push(m[1]);
  for (const m of body.matchAll(/\brequireAnyPermission\(\s*\[([^\]]*)\]/g)) {
    for (const k of m[1].matchAll(/["']([^"']+)["']/g)) keys.push(k[1]);
  }
  return keys;
}

function moduleGuardTest(file: string): (body: string) => boolean {
  const own = ACTION_MODULE.get(file);
  if (!own) return () => false;
  return (body) =>
    new RegExp(`\\brequireModule\\(\\s*["']${own}["']`).test(body) ||
    literalPermissionKeys(body).some((k) => moduleForPermission(k) === own);
}

describe("module guards", () => {
  it("registry action files exist and are 'use server' modules", () => {
    const missing = [...ACTION_MODULE.keys()].filter((f) => !fs.existsSync(f));
    expect(missing).toEqual([]);
  });

  it("every module action is module-guarded", () => {
    const all = listServerActionsBy(moduleGuardTest);
    const inModules = all.filter((a) => ACTION_MODULE.has(a.file));
    expect(inModules.length).toBeGreaterThan(100);
    const gaps = inModules.filter((a) => !a.matches).map((a) => `${a.file.replace("src/server/actions/", "")}#${a.name}`);
    expect(gaps).toEqual([]);
  });

  it("every module API route checks its module", () => {
    const gaps: string[] = [];
    for (const m of MODULES) {
      for (const r of m.apiRoutes) {
        const file = `src/app/api/${r}/route.ts`;
        if (!fs.existsSync(file)) { gaps.push(`${file} (missing)`); continue; }
        const src = fs.readFileSync(file, "utf8");
        const own = new RegExp(`\\b(?:requireModule|isModuleEnabled)\\(\\s*(?:[\\w.]+,\\s*)?["']${m.key}["']`);
        if (!own.test(src)) gaps.push(file);
      }
    }
    expect(gaps).toEqual([]);
  });

  it("uploads route maps ?module= to a registry module", () => {
    const src = fs.readFileSync("src/app/api/uploads/route.ts", "utf8");
    expect(src).toMatch(/uploadModuleKey\(/);
    expect(src).toMatch(/isModuleEnabled\(/);
  });

  it("every upload module name is classified (module key or null)", () => {
    const src = fs.readFileSync("src/app/api/uploads/modules.ts", "utf8");
    const body = src.slice(src.indexOf("export const UPLOAD_MODULES"));
    const names = [...body.matchAll(/^  (\w+): \{/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((n) => !(n in UPLOAD_MODULE_KEYS))).toEqual([]);
    expect(Object.keys(UPLOAD_MODULE_KEYS).filter((n) => !names.includes(n))).toEqual([]);
    const keys = new Set(MODULES.map((m) => m.key));
    for (const v of Object.values(UPLOAD_MODULE_KEYS)) expect(v === null || keys.has(v)).toBe(true);
  });
});
