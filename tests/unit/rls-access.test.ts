/**
 * RLS stage 1 (D-24, docs/improvement/research/RLS_DESIGN.md): the tables below get FORCE RLS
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

const RLS_TABLES = [
  "userRoles",
  "roles",
  "notifications",
  "auditLogs",
  "chatMessages",
  "letters",
  "annualLeaveRequests",
];

// Files allowed to reference the tables without the rules above (with the reason).
const ALLOWLIST: Record<string, string> = {
  "src/db/with-org.ts": "defines withOrg / dbSystem helpers",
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
  return [...found];
}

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

  const identRe = new RegExp(`(?<![\\w.])(${[...idents].map((t) => t.replace(".", "\\.")).join("|")})\\b`);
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
  const users = files
    .map((f) => ({ f, src: fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n") }))
    .map(({ f, src }) => ({ f, src, tables: importedRlsTables(src) }))
    .filter((x) => x.tables.length > 0);

  it("finds the files that use the RLS tables", () => {
    expect(users.length).toBeGreaterThan(15);
  });

  it("every such file imports withOrg (or dbSystem)", () => {
    expect(users.filter((u) => !HELPER_IMPORT_RE.test(u.src)).map((u) => u.f)).toEqual([]);
  });

  it("no direct db query or db.transaction touches an RLS table", () => {
    const offenders = users.flatMap((u) => directDbUses(u.src, u.tables).map((o) => `${u.f} ${o}`));
    expect(offenders).toEqual([]);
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
