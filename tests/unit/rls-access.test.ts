/**
 * RLS (D-24 / D-44): the tables in `src/db/rls-tables.ts` get FORCE RLS
 * keyed on `app.org_id`. Every query on them must run inside `withOrg()` (or deliberately via
 * `dbSystem` / `withOrgOrSystem`), otherwise it silently returns 0 rows once RLS is on.
 *
 * Heuristic static check over src/:
 *  - a file that imports one of these table objects must import a helper from "@/db/with-org"
 *    or `dbSystem` from "@/db";
 *  - no `db.select/selectDistinct/insert/update/delete…` chain and no `db.transaction(…)` body
 *    may reference one of these tables (or an `alias()` of one).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { RLS_TABLES as RLS_TABLE_DEFS } from "@/db/rls-tables";

const RLS_TABLES = RLS_TABLE_DEFS.map((t) => t.ts);

/**
 * 8b.1 (D-44 (б)): files that still query a stage-2 (HR) table outside withOrg. RLS for those
 * tables is not enforced yet (`enforced: false`); this list may only shrink and must be empty
 * before phase8b-rls.sql is applied. Each entry must still offend (stale entries fail the test).
 */
const PENDING_STAGE2: string[] = [
  "src/lib/badges/compute.ts",
  "src/lib/badges/metrics.ts",
  "src/lib/kpi/compute.ts",
  "src/lib/okr/auto-progress.ts",
  "src/lib/quiz/compliance-audience.ts",
  "src/server/actions/annual-leave.ts",
  "src/server/actions/daily-briefing.ts",
  "src/server/actions/employee-change-requests.ts",
  "src/server/actions/employee-details.ts",
  "src/server/actions/employee-employment.ts",
  "src/server/actions/employee-extra.ts",
  "src/server/actions/employees.ts",
  "src/server/actions/hr-dashboard.ts",
  "src/server/actions/hr-file-upload.ts",
  "src/server/actions/kpi.ts",
  "src/server/actions/leave-overlap.ts",
  "src/server/actions/leave-rules.ts",
  "src/server/actions/meetings.ts",
  "src/server/actions/monthly-schedule.ts",
  "src/server/actions/my-profile.ts",
  "src/server/actions/okr.ts",
  "src/server/actions/org-values.ts",
  "src/server/actions/performance-evaluations.ts",
  "src/server/actions/positions.ts",
  "src/server/actions/public-holidays.ts",
  "src/server/actions/review-cycles.ts",
  "src/server/actions/schedule-report.ts",
  "src/server/actions/service-requests.ts",
  "src/server/actions/tasks.ts",
  "src/server/actions/work-schedule.ts",
  "src/server/jobs/feed-auto.ts",
  "src/server/jobs/leave-auto.ts",
  "src/server/queries/leave-conflicts.ts",
];

// Files allowed to reference the tables without the rules above (with the reason).
const ALLOWLIST: Record<string, string> = {
  "src/db/with-org.ts": "defines withOrg / dbSystem helpers",
  "src/server/queries/headcount.ts": "SQL where-fragments only (no queries); callers run them inside withOrg",
  "src/lib/hr/active-leave-sql.ts": "SQL column fragments only (no queries); callers run them inside withOrg",
};

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (p.replace(/\\/g, "/") === "src/db/schema") continue;
      out.push(...listSourceFiles(p));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(p.replace(/\\/g, "/"));
    }
  }
  return out;
}

/** Table identifiers imported (as values) from the Drizzle schema, plus `schema.<table>` uses. */
function importedRlsTables(src: string): string[] {
  const found = new Set<string>();
  const importRe = /import\s+(type\s+)?\{([^}]*)\}\s*from\s*["']@\/db\/schema[^"']*["']/g;
  let m: RegExpExecArray | null;
  while ((m = importRe.exec(src))) {
    if (m[1]) continue; // type-only import
    for (const raw of m[2].split(",")) {
      const spec = raw.trim();
      if (!spec || spec.startsWith("type ")) continue;
      const local = spec.split(/\s+as\s+/).pop()!.trim();
      const imported = spec.split(/\s+as\s+/)[0].trim();
      if (RLS_TABLES.includes(imported)) found.add(local);
    }
  }
  for (const t of RLS_TABLES) {
    if (new RegExp(`\\bschema\\.${t}\\b`).test(src)) found.add(`schema.${t}`);
  }
  // SQL fragment helpers that embed an RLS table: calling one counts as using the table
  for (const name of Object.keys(FRAGMENT_HELPERS)) {
    if (new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from`).test(src)) found.add(name);
  }
  // Raw SQL (sql`… FROM employee_appointments …`) → "raw:<Drizzle name>"
  for (const t of RLS_TABLE_DEFS) {
    if (rawSqlRe(t.sql).test(src)) found.add(`raw:${t.ts}`);
  }
  return [...found];
}

function rawSqlRe(sqlName: string): RegExp {
  return new RegExp(`\\b(?:from|join|into|update)\\s+"?${sqlName}"?(?![\\w])`, "i");
}

/** Helpers (allowlisted fragment modules) → the RLS table their SQL reads. */
const FRAGMENT_HELPERS: Record<string, string> = {
  headcountWhere: "employeeProfiles",
  activeProfileFilter: "employeeProfiles",
  activeLeaveColumns: "employeeLeaves",
};

/** Strip the "schema." / "raw:" prefix (or map a fragment helper) → the Drizzle table name. */
const baseName = (t: string) => FRAGMENT_HELPERS[t] ?? t.replace(/^(schema\.|raw:)/, "");

/** Text of the expression starting at `start`, up to a depth-0 `;`/`,` or an unmatched closer. */
function expressionAt(src: string, start: number): string {
  let depth = 0;
  let inStr: string | null = null;
  let i = start;
  for (; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (c === "\\") { i++; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    if (c === "/" && src[i + 1] === "/") { const nl = src.indexOf("\n", i); i = nl < 0 ? src.length : nl - 1; continue; }
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) { if (depth === 0) break; depth--; }
    else if ((c === ";" || c === ",") && depth === 0) break;
  }
  return src.slice(start, i);
}

/** Direct `db` queries / transactions that reference one of the given identifiers. */
function directDbUses(src: string, tables: string[]): string[] {
  if (tables.length === 0) return [];
  // alias(chatMessages, "x") → x counts as the table too
  const idents = new Set(tables);
  const aliasRe = /(?:const|let)\s+(\w+)\s*=\s*alias\(\s*([\w.]+)\s*,/g;
  let a: RegExpExecArray | null;
  while ((a = aliasRe.exec(src))) if (idents.has(a[2])) idents.add(a[1]);

  const plain = [...idents].filter((t) => !t.startsWith("raw:"));
  const raw = [...idents].filter((t) => t.startsWith("raw:"))
    .map((t) => RLS_TABLE_DEFS.find((d) => d.ts === baseName(t))!.sql);
  const identRe = new RegExp([
    ...(plain.length ? [`(?<![\\w.])(${plain.map((t) => t.replace(".", "\\.")).join("|")})\\b`] : []),
    ...raw.map((n) => `(?i:${rawSqlRe(n).source})`), // case-insensitive for SQL keywords only
  ].join("|"));
  const offenders: string[] = [];
  const dbRe = /(?<![\w.$])db\s*\.\s*(select|selectDistinct|selectDistinctOn|insert|update|delete|transaction|execute|query)\b/g;
  let m: RegExpExecArray | null;
  while ((m = dbRe.exec(src))) {
    const expr = expressionAt(src, m.index);
    if (identRe.test(expr)) {
      const line = src.slice(0, m.index).split("\n").length;
      offenders.push(`line ${line}: db.${m[1]}`);
    }
  }
  return offenders;
}

const HELPER_IMPORT_RE = /from\s*["']@\/db\/with-org["']|import\s*\{[^}]*\bdbSystem\b[^}]*\}\s*from\s*["']@\/db["']/;

describe("RLS stage 1: tables are only queried inside withOrg / dbSystem", () => {
  const files = listSourceFiles("src").filter((f) => !(f in ALLOWLIST));
  const stage2 = new Set(RLS_TABLE_DEFS.filter((t) => t.stage === 2).map((t) => t.ts));
  const pendingAllowed = !RLS_TABLE_DEFS.some((t) => t.stage === 2 && t.enforced);
  const users = files
    .map((f) => ({ f, src: fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n") }))
    .map(({ f, src }) => ({ f, src, tables: importedRlsTables(src) }))
    .filter((x) => x.tables.length > 0);

  it("finds the files that use the RLS tables", () => {
    expect(users.length).toBeGreaterThan(15);
  });

  /** Offending files, with the stage-2-only offenders split out. */
  function offenders() {
    const bad = new Set<string>();
    const stage2Only = new Set<string>();
    for (const u of users) {
      const s1 = u.tables.filter((t) => !stage2.has(baseName(t)));
      const missingHelper = !HELPER_IMPORT_RE.test(u.src);
      const direct1 = directDbUses(u.src, s1);
      const directAll = directDbUses(u.src, u.tables);
      if ((missingHelper && s1.length > 0) || direct1.length > 0) bad.add(u.f);
      else if ((missingHelper && u.tables.length > 0) || directAll.length > 0) stage2Only.add(u.f);
    }
    return { bad: [...bad], stage2Only: [...stage2Only] };
  }

  it("every such file imports withOrg (or dbSystem) and has no direct db query on an RLS table", () => {
    const { bad, stage2Only } = offenders();
    expect(bad).toEqual([]);
    const pending = pendingAllowed ? new Set(PENDING_STAGE2) : new Set<string>();
    expect(stage2Only.filter((f) => !pending.has(f)).sort()).toEqual([]);
  });

  it("PENDING_STAGE2 only shrinks (every entry still offends)", () => {
    const { stage2Only } = offenders();
    expect(PENDING_STAGE2.filter((f) => !stage2Only.includes(f))).toEqual([]);
  });

  it("every allowlisted file still exists", () => {
    expect(Object.keys(ALLOWLIST).filter((f) => !fs.existsSync(f))).toEqual([]);
  });
});

describe("rls-access heuristic self-test", () => {
  it("flags a direct db query on an RLS table", () => {
    const src = `import { notifications } from "@/db/schema";\nawait db.select().from(notifications).where(x);`;
    expect(directDbUses(src, importedRlsTables(src))).toHaveLength(1);
  });

  it("flags a db.transaction body touching an RLS table, and aliases", () => {
    const src = [
      `import { chatMessages, users } from "@/db/schema";`,
      `const r = alias(chatMessages, "r");`,
      `await db.transaction(async (tx) => { await tx.insert(chatMessages).values(v); });`,
      `await db.select().from(users).leftJoin(r, eq(r.id, users.id));`,
    ].join("\n");
    expect(directDbUses(src, importedRlsTables(src))).toHaveLength(2);
  });

  it("flags raw SQL and fragment helpers that read an RLS table", () => {
    const src = [
      `import { headcountWhere } from "@/server/queries/headcount";`,
      `await db.execute(sql\`select 1 from users u join employee_profiles p on p.user_id = u.id\`);`,
      `await db.select().from(users).where(headcountWhere("total"));`,
      `await db.select().from(users); // unrelated`,
    ].join("\n");
    expect(importedRlsTables(src).sort()).toEqual(["headcountWhere", "raw:employeeProfiles"]);
    expect(directDbUses(src, importedRlsTables(src))).toHaveLength(2);
  });

  it("accepts withOrg-wrapped queries and ignores other tables / type imports", () => {
    const src = [
      `import type { roles } from "@/db/schema";`,
      `import { users, annualLeaveRequests } from "@/db/schema";`,
      `await db.select().from(users);`,
      `await withOrg(orgId, (tx) => tx.select().from(annualLeaveRequests));`,
    ].join("\n");
    expect(importedRlsTables(src)).toEqual(["annualLeaveRequests"]);
    expect(directDbUses(src, importedRlsTables(src))).toEqual([]);
  });
});
