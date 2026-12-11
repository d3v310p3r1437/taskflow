/**
 * RLS stage 3 (RM-07 / D-52): the routed `db` (src/db/org-routing.ts) picks the organization from the
 * request session. Code that runs OUTSIDE a request — scripts (seeds, backfills), in-process timers,
 * instrumentation — has no session, so `db` falls back to the org-less app pool: stage-3 tables then
 * return nothing and refuse writes (`new row violates row-level security policy`, PR #23 CI).
 *
 * Static check: starting from the outside-request entry points, follow the imports into src/. A module
 * that imports the routed `db` as a value and references a stage-3 table must either scope it with
 * `asOrg(orgId, …)` or take the client from its caller (a `withOrg` tx / the script's owner client).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { RLS_TABLES } from "@/db/rls-tables";

const STAGE3 = RLS_TABLES.filter((t) => t.routed);

/** src entry points that run outside a request (besides every file under scripts/). */
const OUTSIDE_REQUEST_ROOTS: Record<string, string> = {
  "src/instrumentation.ts": "server start-up (live quiz tick recovery)",
  "src/lib/live-quiz-tick.ts": "setInterval tick",
  "src/lib/wordsearch/emitter.ts": "timers + event fan-out",
  "src/lib/sse/watch.ts": "SSE keepalive / session-watch timers",
  "src/lib/excel/read-sheet.ts": "parse timeout",
  "src/app/api/health/route.ts": "Docker healthcheck (no session)",
  "src/server/jobs/badges-auto.ts": "after() from the (app) layout — daily badge run",
  "src/server/jobs/uploads-orphans.ts": "after() from the (app) layout — daily orphan-upload sweep",
};

/**
 * Files that call next/server `after()`: the callback may run once the request is over (no session),
 * so every module it runs must be an OUTSIDE_REQUEST_ROOTS entry (listed here as the file's jobs).
 */
const AFTER_CALLERS: Record<string, string[]> = {
  "src/app/(app)/layout.tsx": ["src/server/jobs/badges-auto.ts", "src/server/jobs/uploads-orphans.ts"],
};

/**
 * Timer modules that run inside a request: callbacks started by the route handler inherit its async
 * context (session + AsyncLocalStorage scope), so the routed `db` still resolves the organization.
 */
const REQUEST_TIMERS: Record<string, string> = {
  "src/app/api/chat/stream/route.ts": "SSE keepalive started by the handler",
  "src/app/api/quiz/live/[sessionId]/stream/route.ts": "SSE keepalive started by the handler",
  "src/app/api/wordsearch/[id]/stream/route.ts": "SSE keepalive started by the handler",
  "src/app/api/wordsearch/signals/route.ts": "SSE keepalive started by the handler (session/join re-check runs in asOrg)",
};

/**
 * Modules that scope their own routed-db work with asOrg(…). `dbFunctions` = the top-level functions
 * allowed to use the routed `db`: the ones whose body runs inside asOrg and the helpers called only
 * from there. Any other function using `db` fails (cross-org scans belong on `dbSystem`).
 */
type Scoped = Record<string, { dbFunctions: string[]; reason: string }>;
const SCOPED_MODULES: Scoped = {
  "src/lib/live-quiz-tick.ts": {
    dbFunctions: ["processActive", "processQuestionResult", "doStartSession"],
    reason: "runTick/checkScheduledStarts scan via dbSystem and call these inside asOrg(session.organizationId); doStartSession is also called by the manual-start action (request)",
  },
  "src/server/jobs/badges-auto.ts": {
    dbFunctions: ["checkBadgesDaily", "announceBadgeTiers"],
    reason: "checkBadgesDaily runs its body in asOrg(orgId); announceBadgeTiers is called only from there",
  },
};

/** Reachable modules allowed to break the rule (with the reason). */
const ALLOWLIST: Record<string, string> = {
  "src/lib/live-quiz-queries.ts":
    "shared query helpers: live-quiz-tick calls them only inside asOrg(session.organizationId, …); request handlers call them with the session",
};

const norm = (p: string) => path.relative(process.cwd(), p).replace(/\\/g, "/");

function listFiles(dir: string, re: RegExp): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p, re));
    else if (re.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(norm(p));
  }
  return out;
}

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join("src", spec.slice(2));
  else if (spec.startsWith(".")) base = path.join(path.dirname(from), spec);
  else return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return norm(c);
  }
  return null;
}

/** Value imports (static, re-exports, dynamic) — type-only imports are skipped. */
function importsOf(file: string, src: string): string[] {
  const out: string[] = [];
  const re = /(?:import|export)\s+(type\s+)?(?:[^'"`;]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[1]) continue;
    const r = resolveImport(file, m[2] ?? m[3]);
    if (r && !r.startsWith("src/db/schema")) out.push(r);
  }
  return out;
}

const ci = (s: string) => s.replace(/[a-z]/gi, (c) => `[${c.toUpperCase()}${c.toLowerCase()}]`);

/** True when `src` (at `file`) imports the routed `db` as a value. */
export function importsRoutedDb(file: string, src: string): boolean {
  const named = /import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = named.exec(src))) {
    const specs = m[1].split(",").map((s) => s.trim()).filter((s) => s && !s.startsWith("type "));
    if (!specs.some((s) => s.split(/\s+as\s+/)[0] === "db")) continue;
    if (m[2] === "@/db" || resolveImport(file, m[2]) === "src/db/index.ts") return true;
  }
  // const { db } = await import("@/db") / Promise.all([import("@/db"), …]) destructuring { db }
  return /import\(\s*["']@\/db["']\s*\)/.test(src) && /\{\s*db\s*[},]/.test(src);
}

/**
 * Stage-3 tables referenced: value-imported schema objects (static or dynamic `import("@/db/schema…")`),
 * `schema.<table>`, raw SQL names.
 */
export function stage3Refs(src: string): string[] {
  const found = new Set<string>();
  // const [{ liveSessions }] = await Promise.all([import("@/db/schema/quiz"), …]) — the destructuring
  // is not tied to its import here, so once a schema module is imported dynamically any mention of a
  // stage-3 export counts.
  if (/import\(\s*["']@\/db\/schema[^"']*["']\s*\)/.test(src)) {
    for (const t of STAGE3) if (new RegExp(`\\b${t.ts}\\b`).test(src)) found.add(t.ts);
  }
  const importRe = /import\s+(type\s+)?\{([^}]*)\}\s*from\s*["']@\/db\/schema[^"']*["']/g;
  let m: RegExpExecArray | null;
  while ((m = importRe.exec(src))) {
    if (m[1]) continue;
    for (const raw of m[2].split(",")) {
      const spec = raw.trim();
      if (!spec || spec.startsWith("type ")) continue;
      const imported = spec.split(/\s+as\s+/)[0].trim();
      if (STAGE3.some((t) => t.ts === imported)) found.add(imported);
    }
  }
  for (const t of STAGE3) {
    if (new RegExp(`\\bschema\\.${t.ts}\\b`).test(src)) found.add(t.ts);
    const raw = new RegExp(`\\b(?:${["from", "join", "into", "update"].map(ci).join("|")})\\s+"?${ci(t.sql)}"?(?![\\w])`);
    if (raw.test(src)) found.add(`raw:${t.sql}`);
  }
  return [...found];
}

/** Top-level functions (declarations and `const x =`) of a module, with their source text. */
function topLevelChunks(src: string): { name: string; body: string }[] {
  const re = /^(?:export\s+)?(?:async\s+)?(?:function\s+(\w+)|const\s+(\w+)\s*=)/gm;
  const starts: { name: string; at: number }[] = [{ name: "(module)", at: 0 }];
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) starts.push({ name: m[1] ?? m[2], at: m.index });
  return starts.map((s, i) => ({ name: s.name, body: src.slice(s.at, starts[i + 1]?.at ?? src.length) }));
}

/** Uses the routed `db` (not `dbSystem`, not a `tx`/`client` parameter). */
const ROUTED_DB_CALL = /\bdb\s*\.\s*(?:select|selectDistinct|insert|update|delete|execute|transaction|query)\b/;

export function offends(file: string, src: string, scoped = SCOPED_MODULES): string[] {
  if (!importsRoutedDb(file, src)) return [];
  const refs = stage3Refs(src);
  if (!refs.length) return [];
  const reg = scoped[file];
  if (reg) {
    // Only the registered functions (asOrg callers + helpers called only inside asOrg) may use `db`.
    return topLevelChunks(src)
      .filter((c) => ROUTED_DB_CALL.test(c.body) && !reg.dbFunctions.includes(c.name))
      .map((c) => `${c.name}(): routed db outside the registered asOrg-scoped functions`);
  }
  // asOrg somewhere in the file is not enough — a new unscoped query would slip through.
  if (/\basOrg\s*\(/.test(src)) return [`uses asOrg but is not in SCOPED_MODULES (${refs.join(", ")})`];
  return refs;
}

/**
 * A root that scopes its calls with asOrg(…) covers the modules it reaches: a registered scoped module,
 * or a script whose per-org loop runs inside asOrg (scripts/dry-run/kpi-4.6.ts).
 */
const rootScoped = (root: string) =>
  root in SCOPED_MODULES || (root.startsWith("scripts/") && /\basOrg\s*\(/.test(fs.readFileSync(root, "utf8")));

function closure(roots: string[]): Map<string, string> {
  const via = new Map<string, string>();
  const queue = roots.map((r) => [r, r] as const);
  while (queue.length) {
    const [f, from] = queue.shift()!;
    if (via.has(f)) continue;
    via.set(f, from);
    for (const i of importsOf(f, fs.readFileSync(f, "utf8"))) queue.push([i, f]);
  }
  return via;
}

describe("RLS stage 3: no routed db on stage-3 tables outside a request", () => {
  const scriptRoots = listFiles("scripts", /\.(ts|mts|mjs)$/);
  const roots = [...scriptRoots, ...Object.keys(OUTSIDE_REQUEST_ROOTS)];

  it("the entry points exist", () => {
    expect(scriptRoots.length).toBeGreaterThan(10);
    for (const r of Object.keys(OUTSIDE_REQUEST_ROOTS)) expect(fs.existsSync(r), r).toBe(true);
  });

  it("every server-side timer module is a registered entry point", () => {
    const timers = listFiles("src", /\.tsx?$/)
      .filter((f) => !f.startsWith("src/hooks/") && !f.startsWith("src/components/"))
      .filter((f) => {
        const src = fs.readFileSync(f, "utf8");
        return /\b(setInterval|setTimeout)\s*\(/.test(src) && !/^\s*["']use client["']/m.test(src);
      });
    const missing = timers.filter((f) => !(f in OUTSIDE_REQUEST_ROOTS) && !(f in REQUEST_TIMERS));
    expect(missing, "add the file to OUTSIDE_REQUEST_ROOTS (its callbacks may run without a session) or REQUEST_TIMERS").toEqual([]);
    for (const f of Object.keys(REQUEST_TIMERS)) expect(timers, `${f}: stale REQUEST_TIMERS entry`).toContain(f);
  });

  it("every after() caller is registered and its jobs are entry points", () => {
    const callers = listFiles("src", /\.tsx?$/).filter((f) =>
      /import\s*\{[^}]*\bafter\b[^}]*\}\s*from\s*["']next\/server["']/.test(fs.readFileSync(f, "utf8")),
    );
    expect(callers.filter((f) => !(f in AFTER_CALLERS)), "add the file to AFTER_CALLERS with the modules its after() runs").toEqual([]);
    for (const [f, jobs] of Object.entries(AFTER_CALLERS)) {
      expect(callers, `${f}: stale AFTER_CALLERS entry`).toContain(f);
      for (const j of jobs) expect(j in OUTSIDE_REQUEST_ROOTS, `${j}: add to OUTSIDE_REQUEST_ROOTS`).toBe(true);
    }
  });

  it("reachable modules scope stage-3 access with asOrg or take the client from the caller", () => {
    const unscoped = roots.filter((r) => !rootScoped(r));
    expect(unscoped.length).toBeLessThan(roots.length); // kpi-4.6 dry-run is asOrg-scoped
    const via = closure(unscoped);
    expect(via.size).toBeGreaterThan(unscoped.length);
    const offenders: string[] = [];
    for (const [f, from] of via) {
      if (!f.startsWith("src/") || f in ALLOWLIST) continue;
      const refs = offends(f, fs.readFileSync(f, "utf8"));
      if (refs.length) offenders.push(`${f} (reached from ${from}): routed db + ${refs.join(", ")}`);
    }
    expect(offenders).toEqual([]);
  });

  it("allowlist entries are still reachable and still offend", () => {
    const via = closure(roots.filter((r) => !rootScoped(r)));
    for (const f of Object.keys(ALLOWLIST)) {
      expect(via.has(f), `${f} no longer reachable — drop it`).toBe(true);
      expect(offends(f, fs.readFileSync(f, "utf8")).length, `${f} no longer offends — drop it`).toBeGreaterThan(0);
    }
  });

  it("detector catches the PR #23 pattern (default client = routed db)", () => {
    const before = [
      'import { db } from "@/db";',
      'import { publicHolidays } from "@/db/schema";',
      "export async function f(orgId: string, client: Pick<typeof db, \"insert\"> = db) {",
      "  await client.insert(publicHolidays).values([]);",
      "}",
    ].join("\n");
    expect(offends("src/lib/default-holidays.ts", before)).toEqual(["publicHolidays"]);
    expect(offends("src/lib/x.ts", 'import { db } from "@/db";\nawait db.execute(sql`select * from org_units`);')).toEqual(["raw:org_units"]);
    expect(offends("src/lib/x.ts", `${before}\nasOrg(orgId, () => 1);`)).toEqual([
      "uses asOrg but is not in SCOPED_MODULES (publicHolidays)",
    ]);
    expect(offends("src/lib/x.ts", before.replace('import { db } from "@/db";', 'import type { db } from "@/db";'))).toEqual([]);
    expect(offends("src/lib/x.ts", 'import { db } from "@/db";\nimport { permissions } from "@/db/schema";')).toEqual([]); // not under RLS
  });

  it("detector catches dynamic schema imports (instrumentation pattern)", () => {
    const dyn = [
      "const [{ db }, { liveSessions }] = await Promise.all([",
      '  import("@/db"),',
      '  import("@/db/schema/quiz"),',
      "]);",
      "await db.select().from(liveSessions);",
    ].join("\n");
    expect(offends("src/instrumentation.ts", dyn)).toEqual(["liveSessions"]);
    const sys = dyn.replace("{ db }", "{ dbSystem }").replace("await db.", "await dbSystem.");
    expect(stage3Refs(sys)).toEqual(["liveSessions"]); // still detected — [] below is because of dbSystem
    expect(offends("src/instrumentation.ts", sys)).toEqual([]);
  });

  it("scoped modules: only the registered functions may use the routed db", () => {
    const tick = [
      'import { db, dbSystem } from "@/db";',
      'import { asOrg } from "@/db/org-routing";',
      'import { liveSessions } from "@/db/schema/quiz";',
      "async function runTick() {",
      "  const s = await dbSystem.select().from(liveSessions);",
      "  for (const x of s) await asOrg(x.organizationId, () => processActive(x));",
      "}",
      "async function processActive(x: { id: string }) {",
      "  await db.update(liveSessions).set({}).where(eq(liveSessions.id, x.id));",
      "}",
    ].join("\n");
    const reg: Scoped = { "src/lib/t.ts": { dbFunctions: ["processActive"], reason: "test" } };
    expect(offends("src/lib/t.ts", tick, reg)).toEqual([]);
    // a new unscoped query in the tick itself is caught
    const bad = tick.replace("await dbSystem.select()", "await db\n    .select()");
    expect(offends("src/lib/t.ts", bad, reg)).toEqual(["runTick(): routed db outside the registered asOrg-scoped functions"]);
  });
});

describe("RLS stage 3: Better-Auth hooks run without an organization context", () => {
  // The sign-in request carries no session yet, so the routed db would fall back to the bare pool and
  // users / organizations (batch 3b) would read as empty: the inactive-account check and the lockout
  // would silently pass (fail-open). Auth hooks use dbSystem or withOrg(<user's org>) only.
  // Only the file itself is checked: the helpers it calls (writeAuditLog, notifySystem,
  // usersWithPermission) take an explicit org through withOrg — keep it that way when changing them.
  it("src/lib/auth/server.ts does not import the routed db", () => {
    const f = "src/lib/auth/server.ts";
    expect(importsRoutedDb(f, fs.readFileSync(f, "utf8"))).toBe(false);
  });
});
