/**
 * DB-level RLS check (8b.0): runs against the dev/CI database (never production) as the app role
 * `taskflow_app` (DATABASE_URL_APP) and the owner (DATABASE_URL).
 *
 * For every table in RLS_TABLES with `enforced: true`:
 *  - RLS is enabled AND forced, and every policy has a USING and (for writes) WITH CHECK clause;
 *  - without `app.org_id` the app role sees 0 rows;
 *  - with `app.org_id = X` the app role sees exactly the owner's rows of org X (sampled orgs).
 * Plus a write probe on notifications: inserting a row of another org is refused (WITH CHECK).
 *
 * Usage: npm run test:db   (reads .env through with-dev-env.mjs)
 */
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AUTH_GRANTS, RLS_TABLES } from "@/db/rls-tables";

const ownerUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;

function assertNotProduction(raw: string | undefined): string {
  if (!raw) throw new Error("DATABASE_URL / DATABASE_URL_APP must be set (run via npm run test:db)");
  const u = new URL(raw);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
  return raw;
}

const owner = postgres(assertNotProduction(ownerUrl), { max: 1, onnotice: () => {} });
const app = postgres(assertNotProduction(appUrl), { max: 1, onnotice: () => {} });

const enforced = RLS_TABLES.filter((t) => t.enforced);

/** Org-scoped row count as the app role inside a transaction with `app.org_id` = orgId (or unset). */
async function appCount(table: string, orgId: string | null): Promise<number> {
  return app.begin(async (tx) => {
    if (orgId) await tx`select set_config('app.org_id', ${orgId}, true)`;
    const [row] = await tx.unsafe(`select count(*)::int as n from "${table}"`);
    return Number(row?.n);
  }) as Promise<number>;
}

/** The owner's view of the same rows (bypasses RLS). */
async function ownerCount(table: string, kind: string, orgId: string): Promise<number> {
  const where =
    kind === "via-users"
      ? `exists (select 1 from users u where u.id = t.user_id and u.organization_id = $1)`
      : kind === "roles"
        ? `(t.organization_id is null or t.organization_id = $1)`
        : `t.organization_id = $1`;
  const [row] = await owner.unsafe(`select count(*)::int as n from "${table}" t where ${where}`, [orgId]);
  return Number(row?.n);
}

let orgIds: string[] = [];

beforeAll(async () => {
  const [{ who }] = await app`select current_user as who`;
  expect(who).toBe("taskflow_app");
  const rows = await owner`select id from organizations order by created_at limit 3`;
  orgIds = rows.map((r) => r.id as string);
  expect(orgIds.length).toBeGreaterThan(0);
});

afterAll(async () => {
  await Promise.all([owner.end(), app.end()]);
});

describe("RLS: catalog", () => {
  it.each(enforced.map((t) => t.sql))("%s has RLS enabled and forced, policies with USING/WITH CHECK", async (table) => {
    const [cls] = await owner`
      select relrowsecurity as on, relforcerowsecurity as forced
      from pg_class where relname = ${table} and relnamespace = 'public'::regnamespace`;
    expect(cls, `table ${table} missing`).toBeDefined();
    expect(cls.on).toBe(true);
    expect(cls.forced).toBe(true);

    const policies = await owner`
      select policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' and tablename = ${table}`;
    expect(policies.length).toBeGreaterThan(0);
    for (const p of policies) {
      expect(p.qual, `${table}.${p.policyname} USING`).toMatch(/app\.org_id/);
      if (p.cmd !== "SELECT") expect(p.with_check, `${table}.${p.policyname} WITH CHECK`).toMatch(/app\.org_id/);
    }
  });

  it("the app role cannot bypass RLS", async () => {
    const [r] = await owner`select rolbypassrls, rolsuper from pg_roles where rolname = 'taskflow_app'`;
    expect(r.rolbypassrls).toBe(false);
    expect(r.rolsuper).toBe(false);
  });
});

describe("RLS: rows", () => {
  it.each(enforced.map((t) => [t.sql, t.kind] as const))("%s: 0 rows without app.org_id", async (table, kind) => {
    const n = await appCount(table, null);
    if (kind === "roles") {
      // system roles (organization_id NULL) stay readable by design
      const [row] = await owner`select count(*)::int as n from roles where organization_id is null`;
      expect(n).toBe(row.n);
    } else {
      expect(n).toBe(0);
    }
  });

  it.each(enforced.map((t) => [t.sql, t.kind] as const))("%s: an org sees exactly its own rows", async (table, kind) => {
    for (const orgId of orgIds) {
      expect(await appCount(table, orgId), `${table} @ ${orgId}`).toBe(await ownerCount(table, kind, orgId));
    }
  });
});

describe("RLS stage 3: routed connections (app.org_id as a startup parameter)", () => {
  const routed = enforced.filter((t) => t.routed);
  it.each(routed.map((t) => t.sql))("%s: a per-org connection sees exactly its org's rows", async (table) => {
    for (const orgId of orgIds) {
      const pool = postgres(assertNotProduction(appUrl), { max: 1, onnotice: () => {}, connection: { "app.org_id": orgId } });
      try {
        const [row] = await pool.unsafe(`select count(*)::int as n from "${table}"`);
        expect(Number(row.n), `${table} @ ${orgId}`).toBe(await ownerCount(table, "org", orgId));
      } finally {
        await pool.end();
      }
    }
  });
});

describe("RLS: writes", () => {
  it("WITH CHECK refuses a row of another org (notifications)", async () => {
    const [u] = await owner`select id, organization_id from users order by created_at limit 1`;
    const other = "00000000-0000-4000-8000-000000000000";
    await expect(
      app.begin(async (tx) => {
        await tx`select set_config('app.org_id', ${other}, true)`;
        await tx`insert into notifications (organization_id, user_id, type, title)
                 values (${u.organization_id}, ${u.id}, 'rls_probe', 'rls probe')`;
      }),
    ).rejects.toThrow(/row-level security/);
  });
});

describe.runIf(AUTH_GRANTS.enforced)("Auth tables: app role column grants (D-45)", () => {
  it.each(AUTH_GRANTS.secretColumns.map(([t, c]) => `${t}.${c}`))("app role cannot read %s", async (tc) => {
    const [t, c] = tc.split(".");
    const [r] = await owner`select has_column_privilege('taskflow_app', ${t}, ${c}, 'SELECT') as ok`;
    expect(r.ok).toBe(false);
  });

  it.each(AUTH_GRANTS.required.map(([t, p]) => `${t}:${p}`))("app role keeps %s", async (tp) => {
    const [t, p] = tp.split(":");
    const [r] = await owner`select has_table_privilege('taskflow_app', ${t}, ${p}) as ok`;
    expect(r.ok).toBe(true);
  });

  it.each(AUTH_GRANTS.requiredColumns.map(([t, c, p]) => `${t}.${c}:${p}`))("app role keeps %s", async (tcp) => {
    const [tc, p] = tcp.split(":");
    const [t, c] = tc.split(".");
    const [r] = await owner`select has_column_privilege('taskflow_app', ${t}, ${c}, ${p}) as ok`;
    expect(r.ok).toBe(true);
  });

  it("a real read of accounts.password as the app role is refused", async () => {
    await expect(app`select password from accounts limit 1`).rejects.toThrow(/permission denied/);
  });
});
