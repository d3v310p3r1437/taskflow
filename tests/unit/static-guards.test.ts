/**
 * Phase-2 static guards: freeze today's state so regressions fail and fixes are noticed.
 * - every "use server" export must call a session/permission guard (SEC-001 class)
 * - no new actions taking a client-supplied organization id (CLAUDE.md: never trust it)
 * - no arbitrary color classes (CLAUDE.md styling rule)
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { listServerActions, takesOrgIdParam } from "./server-action-guards";

const actions = listServerActions();
const key = (a: { file: string; name: string }) => `${a.file.replace("src/server/actions/", "")}#${a.name}`;
const byKey = new Map(actions.map((a) => [key(a), a]));

// Known unguarded actions → audit id. Remove an entry once the action is guarded.
// SEC-001 / PLAT-003 fixed in phase 3: layout checks moved to src/server/jobs, helpers to src/server/queries.
const UNGUARDED_KNOWN: Record<string, string> = {};

// Actions that accept an organization id from the caller (guarded ones use it as a super-admin override).
const ORG_ID_PARAM_KNOWN = new Set([
  "employee-employment.ts#listOrgUnitsForHr",
  "employee-employment.ts#listPositionsForHr",
  "employee-employment.ts#getOrgNameForHr",
  "unit-types.ts#getUnitTypes",
]);

describe("server actions: session/permission guard", () => {
  it("finds the server action modules", () => {
    expect(actions.length).toBeGreaterThan(400);
  });

  it("no unguarded action outside the known list", () => {
    const unguarded = actions.filter((a) => !a.guarded).map(key);
    expect(unguarded.filter((k) => !(k in UNGUARDED_KNOWN))).toEqual([]);
  });

  it("every known-list entry still exists", () => {
    expect(Object.keys(UNGUARDED_KNOWN).filter((k) => !byKey.has(k))).toEqual([]);
  });

  for (const [k, id] of Object.entries(UNGUARDED_KNOWN)) {
    knownBug(id, `${k} calls a session/permission guard`, () => {
      expect(byKey.get(k)?.guarded).toBe(true);
    });
  }
});

describe("server-only modules", () => {
  it("src/server/jobs and src/server/queries never become client-callable actions", () => {
    const offenders: string[] = [];
    for (const dir of ["src/server/jobs", "src/server/queries"]) {
      for (const f of fs.readdirSync(dir)) {
        if (/^\s*["']use server["'];?\s*$/m.test(fs.readFileSync(path.join(dir, f), "utf8"))) offenders.push(`${dir}/${f}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("server actions: client-supplied organization id", () => {
  it("no new action takes organizationId/orgId as a parameter", () => {
    const withParam = actions.filter(takesOrgIdParam).map(key);
    expect(withParam.filter((k) => !ORG_ID_PARAM_KNOWN.has(k))).toEqual([]);
  });

  it("known list has no stale entries (shrink it when fixed)", () => {
    const withParam = new Set(actions.filter(takesOrgIdParam).map(key));
    expect([...ORG_ID_PARAM_KNOWN].filter((k) => !withParam.has(k))).toEqual([]);
  });
});

describe("server actions: internal error text (CODE-002)", () => {
  // Typed errors whose message is written for the user (Mongolian) may be returned as-is.
  const USER_FACING_ERROR = /instanceof\s+(?:AuthError|\w+GuardError|\w+ConflictError)\b/;

  it("no action returns err.message / error.message to the user (use actionErrorMessage)", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { walk(p); continue; }
        if (!/\.tsx?$/.test(e.name) || /\.test\.tsx?$/.test(e.name)) continue;
        const lines = fs.readFileSync(p, "utf8").split(/\r?\n/);
        // A caught error's text: err.message, err?.message, (err as Error).message, cause.message, String(err).
        const ERR_TEXT =
          /(?:\b(?:err|e|error|ex|cause)\??|\(\s*(?:err|e|error|ex)\s+as\s+\w+\s*\))\.message\b|\bString\(\s*(?:err|e|error|ex)\s*\)/;
        // variables holding it, e.g. `const msg = err instanceof Error ? err.message : ""`
        const msgVars = new Set<string>();
        for (const l of lines) {
          const m = /\b(?:const|let)\s+(\w+)\s*=\s*(.*)$/.exec(l);
          if (m && ERR_TEXT.test(m[2])) msgVars.add(m[1]);
        }
        lines.forEach((l, i) => {
          if (/^\s*(\/\/|\*)/.test(l) || USER_FACING_ERROR.test(l)) return;
          // `error:` / `message:` on this line, or the value continuing on the next line
          const field = /\b(?:error|message)\s*:\s*(.*)$/.exec(l);
          if (!field) return;
          const value = field[1].trim() === "" ? (lines[i + 1] ?? "") : field[1];
          const direct = ERR_TEXT.test(value);
          const viaVar = [...msgVars].some((v) => new RegExp(`^\\s*${v}\\b`).test(value));
          if (direct || viaVar) hits.push(`${p}:${i + 1}`);
        });
      }
    };
    walk("src/server/actions");
    walk("src/app/api");
    expect(hits).toEqual([]);
  });
});

describe("quiz practice actions (SEC-006)", () => {
  it("practice actions that take an attemptId refuse non-practice quizzes", () => {
    const practice = actions.filter((a) => a.file.endsWith("quiz-practice.ts") && /\battemptId\b/.test(a.params));
    expect(practice.map((a) => a.name).sort()).toEqual(["finishPracticeAttempt", "submitPracticeAnswer"]);
    for (const a of practice) expect(a.body, a.name).toMatch(/\.mode !== "practice"/);
  });
});

describe("HTML sanitizer config (DEP-003)", () => {
  it("dompurify vulnerable modes stay off (SAFE_FOR_TEMPLATES / IN_PLACE / RETURN_DOM*)", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          const code = fs.readFileSync(p, "utf8").split(/\r?\n/).filter((l) => !/^\s*(\/\/|\*)/.test(l)).join("\n");
          if (/\b(?:SAFE_FOR_TEMPLATES|IN_PLACE|RETURN_DOM\w*)\s*:/.test(code)) hits.push(p);
        }
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });
});

describe("styling", () => {
  it("no arbitrary color values in class names (bg-[hsl(...)], text-[#...])", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(tsx?|css)$/.test(e.name)) {
          const src = fs.readFileSync(p, "utf8");
          for (const m of src.matchAll(/[\w:-]+-\[(?:hsl|rgb|oklch|#)[^\]]*\]/g)) hits.push(`${p}: ${m[0]}`);
        }
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });
});
