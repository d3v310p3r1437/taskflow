import { describe, expect, it } from "vitest";
import { findUngrantableKeys, isPlatformPermission } from "./catalog";

describe("permission catalog — AUTH-004 ceiling", () => {
  it("organization create/toggle are platform keys", () => {
    expect(isPlatformPermission("organizations:create")).toBe(true);
    expect(isPlatformPermission("organizations:toggle")).toBe(true);
    expect(isPlatformPermission("organizations:modules")).toBe(true);
    expect(isPlatformPermission("organizations:update")).toBe(false);
  });

  it("an editor may add keys they hold", () => {
    expect(findUngrantableKeys({ addedKeys: ["hr:read"], editorKeys: new Set(["hr:read", "roles:update"]) })).toEqual([]);
  });

  it("an editor may not add keys they lack", () => {
    expect(findUngrantableKeys({ addedKeys: ["audit:read"], editorKeys: new Set(["hr:read"]) })).toEqual(["audit:read"]);
  });

  it("self-scoped keys of the default HR / quiz-taker roles may be handed out (regression)", () => {
    expect(findUngrantableKeys({ addedKeys: ["hr:read", "hr:write", "employee:read-own"], editorKeys: new Set(["hr:read", "hr:write"]) })).toEqual([]);
    expect(findUngrantableKeys({ addedKeys: ["quiz:take"], editorKeys: new Set(["quiz:manage"]) })).toEqual([]);
  });

  it("D-34: the org-wide key covers its own-unit variant, not the other way round", () => {
    expect(findUngrantableKeys({ addedKeys: ["hr:read:unit"], editorKeys: new Set(["hr:read"]) })).toEqual([]);
    expect(findUngrantableKeys({ addedKeys: ["hr:read"], editorKeys: new Set(["hr:read:unit"]) })).toEqual(["hr:read"]);
    expect(findUngrantableKeys({ addedKeys: ["okr:manage:unit"], editorKeys: new Set(["hr:read"]) })).toEqual(["okr:manage:unit"]);
  });

  it("D-34: only real catalog pairs count (no invented :unit keys)", () => {
    expect(findUngrantableKeys({ addedKeys: ["audit:read:unit"], editorKeys: new Set(["audit:read"]) })).toEqual(["audit:read:unit"]);
    expect(findUngrantableKeys({ addedKeys: ["nope:unit"], editorKeys: new Set(["nope"]) })).toEqual(["nope:unit"]);
  });

  it("D-34 convention: every catalog :unit key has its org-wide base key (same module)", () => {
    const orphans = PERMISSIONS.filter((p) => p.key.endsWith(":unit"))
      .filter((p) => PERMISSION_BY_KEY.get(p.key.slice(0, -":unit".length))?.module !== p.module)
      .map((p) => p.key);
    expect(orphans).toEqual([]);
  });

  it("platform keys are refused even when the editor holds them", () => {
    expect(findUngrantableKeys({ addedKeys: ["organizations:create"], editorKeys: new Set(["organizations:create"]) })).toEqual([
      "organizations:create",
    ]);
  });
});

import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_ROLES, PERMISSIONS, PERMISSION_BY_KEY, PERMISSION_MODULES, QUIZ_TAKER_ROLE, RETIRED_PERMISSION_KEYS,
} from "./catalog";
import { QUIZ_TAKER_ROLE_NAME, QUIZ_TAKE_PERM } from "@/lib/quiz-taker-guard";

describe("permission catalog — single source (RBAC_PROPOSAL Б)", () => {
  it("keys are unique, modules known, labels Mongolian", () => {
    expect(PERMISSION_BY_KEY.size).toBe(PERMISSIONS.length);
    for (const p of PERMISSIONS) {
      expect(PERMISSION_MODULES[p.module], p.key).toBeDefined();
      expect(p.label, p.key).toMatch(/[А-Яа-яӨөҮүЁё]/);
      for (const k of p.implies ?? []) expect(PERMISSION_BY_KEY.has(k), `${p.key} implies ${k}`).toBe(true);
    }
  });

  it("default roles reference catalog keys only; quiz-taker constants agree", () => {
    for (const r of DEFAULT_ROLES) for (const k of r.keys) expect(PERMISSION_BY_KEY.has(k), `${r.name}: ${k}`).toBe(true);
    expect(QUIZ_TAKER_ROLE).toBe(QUIZ_TAKER_ROLE_NAME);
    expect(PERMISSION_BY_KEY.has(QUIZ_TAKE_PERM)).toBe(true);
  });

  it("org-admin holds the Q-21 / D-17 explicit keys, never platform or self keys", () => {
    const admin = DEFAULT_ROLES.find((r) => r.name === "org-admin")!;
    for (const k of ["compliance:exempt", "tasks:assign:org", "vision:manage", "files:admin"]) expect(admin.keys).toContain(k);
    for (const k of admin.keys) expect(PERMISSION_BY_KEY.get(k)!.scope).toBe("org");
  });

  it("retired keys are not in the catalog", () => {
    for (const k of RETIRED_PERMISSION_KEYS) expect(PERMISSION_BY_KEY.has(k)).toBe(false);
  });

  it("every permission key checked in code exists in the catalog", () => {
    const used = new Set<string>();
    const CHECK = /\b(?:requirePermission|requireAnyPermission|useHasPermission|hasPermission|perms\.includes|permissions\.includes)\(\s*\[?\s*((?:"[a-z-]+:[a-z:-]+"\s*,?\s*)+)/g;
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          const src = fs.readFileSync(p, "utf8");
          for (const m of src.matchAll(CHECK)) for (const k of m[1].matchAll(/"([a-z-]+:[a-z:-]+)"/g)) used.add(k[1]);
          for (const m of src.matchAll(/permission(?:Key)?:\s*"([a-z-]+:[a-z:-]+)"/g)) used.add(m[1]);
          // permission lists such as MANAGEMENT_PERMS / COMPLIANCE_EXEMPT_PERMS
          for (const m of src.matchAll(/_PERMS\s*=\s*\[([^\]]*)\]/g)) for (const k of m[1].matchAll(/"([a-z-]+:[a-z:-]+)"/g)) used.add(k[1]);
        }
      }
    };
    walk("src");
    const unknown = [...used].filter((k) => !PERMISSION_BY_KEY.has(k));
    expect(unknown).toEqual([]);
  });
});
