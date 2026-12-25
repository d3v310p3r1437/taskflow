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
async function ownerCount(table: string, orgId: string): Promise<number> {
  const meta = RLS_TABLES.find((x) => x.sql === table);
  if (!meta) throw new Error(`${table} is not in RLS_TABLES`);
  const { kind, parent } = meta;
  const where =
    kind === "via-parent" && parent
      ? `exists (select 1 from "${parent.table}" p where p.id = t."${parent.fk}" and p.organization_id = $1)`
      : kind === "via-users"
      ? `exists (select 1 from users u where u.id = t.user_id and u.organization_id = $1)`
      : kind === "roles"
        ? `(t.organization_id is null or t.organization_id = $1)`
        : kind === "own-org"
          ? `t.id = $1`
          : kind === "via-role"
            ? `exists (select 1 from roles r where r.id = t.role_id and (r.organization_id is null or r.organization_id = $1))`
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
    const meta = RLS_TABLES.find((t) => t.sql === table);
    // via-parent: the policy delegates to the parent row, which must itself be under enforced RLS
    const expected = meta?.kind === "via-parent" && meta.parent
      ? new RegExp(`FROM ${meta.parent.table} p\\s+WHERE \\(p\\.id = ${table}\\.${meta.parent.fk}\\)`)
      : /app\.org_id/;
    for (const p of policies) {
      // via-role: the read policy follows the role's own RLS (FROM roles); writes pin app.org_id
      const exp = meta?.kind === "via-role" && p.cmd === "SELECT"
        ? /FROM roles r\s+WHERE \(r\.id = role_permissions\.role_id\)/
        : expected;
      expect(p.qual, `${table}.${p.policyname} USING`).toMatch(exp);
      if (p.cmd !== "SELECT") expect(p.with_check, `${table}.${p.policyname} WITH CHECK`).toMatch(exp);
    }
  });

  it.each(enforced.filter((t) => t.kind === "via-parent").map((t) => [t.sql, t.parent?.table] as const))(
    "%s: parent %s is an enforced org table",
    (_table, parentTable) => {
      expect(enforced.some((t) => t.sql === parentTable && t.kind === "org")).toBe(true);
    },
  );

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
    } else if (kind === "via-role") {
      // …and so do their permissions
      const [row] = await owner`select count(*)::int as n from role_permissions rp join roles r on r.id = rp.role_id where r.organization_id is null`;
      expect(n).toBe(row.n);
    } else {
      expect(n).toBe(0);
    }
  });

  it.each(enforced.map((t) => t.sql))("%s: an org sees exactly its own rows", async (table) => {
    for (const orgId of orgIds) {
      expect(await appCount(table, orgId), `${table} @ ${orgId}`).toBe(await ownerCount(table, orgId));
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
        expect(Number(row.n), `${table} @ ${orgId}`).toBe(await ownerCount(table, orgId));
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

/**
 * RM-07 batch 3a: child tables without organization_id follow their parent row. The seed fills few of
 * them, so each probe writes parent + child as the app role in org A inside one transaction, then
 * switches app.org_id to org B (same transaction) — the child must disappear — and rolls back.
 */
describe("RLS: via-parent child tables (batch 3a)", () => {
  const ROLLBACK = new Error("probe rollback");
  type Tx = postgres.TransactionSql;
  let A: { org: string; user: string; unit: string };
  let B: { org: string; user: string; unit: string };

  async function pick(org: string) {
    const [u] = await owner`select id from users where organization_id = ${org} order by created_at limit 1`;
    const [o] = await owner`select id from org_units where organization_id = ${org} order by created_at limit 1`;
    return { org, user: u?.id as string, unit: o?.id as string };
  }

  async function asApp(org: string, fn: (tx: Tx) => Promise<void>): Promise<void> {
    await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${org}, true)`;
      await fn(tx);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  }

  async function visible(tx: Tx, org: string, table: string, id: string): Promise<number> {
    await tx`select set_config('app.org_id', ${org}, true)`;
    const [r] = await tx.unsafe(`select count(*)::int as n from "${table}" where id = $1`, [id]);
    return Number(r.n);
  }

  beforeAll(async () => {
    expect(orgIds.length, "needs two organizations").toBeGreaterThanOrEqual(2);
    [A, B] = [await pick(orgIds[0]), await pick(orgIds[1])];
    for (const x of [A, B]) expect(x.user && x.unit, `users + org_units in ${x.org}`).toBeTruthy();
  });

  it("conversation_members / announcement_reads / task_actions / user_org_units: visible only with the parent's org", async () => {
    await asApp(A.org, async (tx) => {
      const [c] = await tx`insert into conversations (organization_id, created_by) values (${A.org}, ${A.user}) returning id`;
      const [cm] = await tx`insert into conversation_members (conversation_id, user_id) values (${c.id}, ${A.user}) returning id`;
      const [an] = await tx`insert into announcements (organization_id, author_id, title, content)
                            values (${A.org}, ${A.user}, 'rls probe', 'rls probe') returning id`;
      const [ar] = await tx`insert into announcement_reads (announcement_id, user_id) values (${an.id}, ${A.user}) returning id`;
      const [t] = await tx`insert into tasks (organization_id, batch_id, title, assigned_by, assigned_to)
                           values (${A.org}, gen_random_uuid(), 'rls probe', ${A.user}, ${A.user}) returning id`;
      const [ta] = await tx`insert into task_actions (task_id, actor_id, action_type) values (${t.id}, ${A.user}, 'probe') returning id`;
      const [uou] = await tx`insert into user_org_units (user_id, org_unit_id) values (${A.user}, ${A.unit}) returning id`;
      const rows = [["conversation_members", cm.id], ["announcement_reads", ar.id], ["task_actions", ta.id], ["user_org_units", uou.id]];
      for (const [table, id] of rows) {
        expect(await visible(tx, A.org, table, id), `${table} @ A`).toBe(1);
        expect(await visible(tx, B.org, table, id), `${table} @ B`).toBe(0);
      }
    });
  });

  it("user_org_units: WITH CHECK refuses a user of another org (USER_IN_ORG)", async () => {
    await expect(
      asApp(A.org, async (tx) => {
        await tx`insert into user_org_units (user_id, org_unit_id) values (${B.user}, ${A.unit})`;
      }),
    ).rejects.toThrow(/row-level security/);
  });

  it("task_actions: WITH CHECK refuses a row for another org's task", async () => {
    await expect(
      asApp(B.org, async (tx) => {
        const [t] = await tx`insert into tasks (organization_id, batch_id, title, assigned_by, assigned_to)
                             values (${B.org}, gen_random_uuid(), 'rls probe', ${B.user}, ${B.user}) returning id`;
        await tx`select set_config('app.org_id', ${A.org}, true)`;
        await tx`insert into task_actions (task_id, actor_id, action_type) values (${t.id}, ${A.user}, 'probe')`;
      }),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("RLS: identity tables (batch 3b)", () => {
  const ROLLBACK = new Error("probe rollback");
  type Tx = postgres.TransactionSql;
  let A: { org: string; user: string; unit: string };
  let B: { org: string; user: string; unit: string };

  async function pick(org: string) {
    const [u] = await owner`select id from users where organization_id = ${org} order by created_at limit 1`;
    const [o] = await owner`select id from org_units where organization_id = ${org} order by created_at limit 1`;
    return { org, user: u?.id as string, unit: o?.id as string };
  }

  async function asApp(org: string, fn: (tx: Tx) => Promise<void>): Promise<void> {
    await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${org}, true)`;
      await fn(tx);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  }

  beforeAll(async () => {
    expect(orgIds.length, "needs two organizations").toBeGreaterThanOrEqual(2);
    [A, B] = [await pick(orgIds[0]), await pick(orgIds[1])];
    for (const x of [A, B]) expect(x.user && x.unit, `users + org_units in ${x.org}`).toBeTruthy();
  });

  it("users / organizations / accounts: another org's rows are invisible and cannot be updated", async () => {
    const [{ n: bAccounts }] = await owner`select count(*)::int as n from accounts where user_id = ${B.user}`;
    expect(bAccounts, "seed gives org B's user a credential account").toBeGreaterThan(0);
    await asApp(A.org, async (tx) => {
      const count = async (q: string, id: string) => Number((await tx.unsafe(q, [id]))[0].n);
      expect(await count("select count(*)::int as n from users where id = $1", A.user)).toBe(1);
      expect(await count("select count(*)::int as n from users where id = $1", B.user)).toBe(0);
      expect(await count("select count(*)::int as n from organizations where id = $1", A.org)).toBe(1);
      expect(await count("select count(*)::int as n from organizations where id = $1", B.org)).toBe(0);
      expect(await count("select count(*)::int as n from accounts where user_id = $1", B.user)).toBe(0);
      expect((await tx`update users set updated_at = now() where id = ${B.user}`).count).toBe(0);
      expect((await tx`update organizations set updated_at = now() where id = ${B.org}`).count).toBe(0);
      expect((await tx`update users set updated_at = now() where id = ${A.user}`).count).toBe(1);
    });
  });

  it("sessions / accounts: another org's rows cannot be deleted or updated (revokeUserSessions DiD)", async () => {
    // a real session row of org B's user (owner insert; the token column is unreadable for the app)
    const sid = `rls-probe-${Date.now()}`;
    await owner`insert into sessions (id, user_id, token, expires_at) values (${sid}, ${B.user}, ${sid}, now() + interval '1 hour')`;
    try {
      await asApp(A.org, async (tx) => {
        expect((await tx`delete from sessions where user_id = ${B.user}`).count).toBe(0);
        expect((await tx`update accounts set updated_at = now() where user_id = ${B.user}`).count).toBe(0);
      });
      await asApp(B.org, async (tx) => {
        // positive control: the user's own org can revoke it
        expect((await tx`delete from sessions where id = ${sid}`).count).toBe(1);
        expect((await tx`update accounts set updated_at = now() where user_id = ${B.user}`).count).toBeGreaterThan(0);
      });
    } finally {
      await owner`delete from sessions where id = ${sid}`;
    }
  });

  it("users: WITH CHECK refuses moving a user into another org", async () => {
    await expect(
      asApp(A.org, async (tx) => {
        await tx`update users set organization_id = ${B.org} where id = ${A.user}`;
      }),
    ).rejects.toThrow(/row-level security/);
  });

  it("role_permissions: system-role permissions are readable but not writable; own roles are", async () => {
    const [sys] = await owner`select rp.role_id, rp.permission_id from role_permissions rp
                              join roles r on r.id = rp.role_id where r.organization_id is null limit 1`;
    expect(sys, "seed has a system role with permissions").toBeDefined();
    // an own role that lacks at least one permission (org-admin may hold them all)
    const [own] = await owner`select r.id from roles r where r.organization_id = ${A.org}
      and exists (select 1 from permissions p where not exists
                  (select 1 from role_permissions x where x.role_id = r.id and x.permission_id = p.id))
      order by r.created_at limit 1`;
    expect(own, "org A has a role without every permission").toBeDefined();
    const [free] = await owner`select p.id from permissions p
                               where not exists (select 1 from role_permissions x where x.role_id = ${own.id} and x.permission_id = p.id)
                               order by p.key limit 1`;
    expect(free).toBeDefined();
    await asApp(A.org, async (tx) => {
      const [{ n }] = await tx`select count(*)::int as n from role_permissions where role_id = ${sys.role_id}`;
      expect(n).toBeGreaterThan(0);
      expect((await tx`delete from role_permissions where role_id = ${sys.role_id}`).count).toBe(0);
      await tx`insert into role_permissions (role_id, permission_id) values (${own.id}, ${free.id})`;
    });
    // A system role (super-admin) may hold every permission, so no new key can be inserted for it;
    // instead re-point one of the org's own grants at the system role. Postgres applies the RLS
    // WITH CHECK to the new row before the unique index is checked, so this fails on RLS even when
    // the system role already has that permission.
    await expect(
      asApp(A.org, async (tx) => {
        const [rp] = await tx`select id from role_permissions where role_id = ${own.id} and permission_id = ${free.id}`;
        const target = rp ?? (await tx`insert into role_permissions (role_id, permission_id) values (${own.id}, ${free.id}) returning id`)[0];
        await tx`update role_permissions set role_id = ${sys.role_id} where id = ${target.id}`;
      }),
    ).rejects.toThrow(/row-level security/);
  });

  it("batch-3a children: WITH CHECK refuses a user of another org (conversation_members, announcement_*)", async () => {
    const probes: Array<(tx: Tx, conv: string, ann: string) => Promise<unknown>> = [
      (tx, conv) => tx`insert into conversation_members (conversation_id, user_id) values (${conv}, ${B.user})`,
      (tx, _c, ann) => tx`insert into announcement_reads (announcement_id, user_id) values (${ann}, ${B.user})`,
      (tx, _c, ann) => tx`insert into announcement_reactions (announcement_id, user_id, reaction_type) values (${ann}, ${B.user}, 'like')`,
      (tx, _c, ann) => tx`insert into announcement_targets (announcement_id, user_id) values (${ann}, ${B.user})`,
    ];
    const setup = async (tx: Tx) => {
      const [c] = await tx`insert into conversations (organization_id, created_by) values (${A.org}, ${A.user}) returning id`;
      const [an] = await tx`insert into announcements (organization_id, author_id, title, content)
                            values (${A.org}, ${A.user}, 'rls probe', 'rls probe') returning id`;
      return [c.id as string, an.id as string] as const;
    };
    for (const probe of probes) {
      await expect(asApp(A.org, async (tx) => { const [c, an] = await setup(tx); await probe(tx, c, an); }))
        .rejects.toThrow(/row-level security/);
    }
    // positive control: own user, and a unit target without a user (nullable user_id)
    await asApp(A.org, async (tx) => {
      const [c, an] = await setup(tx);
      await tx`insert into conversation_members (conversation_id, user_id) values (${c}, ${A.user})`;
      await tx`insert into announcement_targets (announcement_id, org_unit_id) values (${an}, ${A.unit})`;
    });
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

/** RM-04: dated substitutes — a delegation row is visible / writable only inside its own org. */
describe("RLS: user_delegations (RM-04)", () => {
  const ROLLBACK = new Error("probe rollback");

  it("an org sees its own delegation, another org neither sees nor writes it", async () => {
    const orgs = await owner`select organization_id as org, array_agg(id order by created_at) as ids
                             from users group by organization_id having count(*) >= 2 order by min(created_at) limit 2`;
    expect(orgs.length).toBe(2);
    const [A, B] = orgs.map((r) => ({ org: r.org as string, u1: r.ids[0] as string, u2: r.ids[1] as string }));
    await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${A.org}, true)`;
      const [d] = await tx`insert into user_delegations (organization_id, delegator_id, delegate_id, starts_on, ends_on, created_by)
                           values (${A.org}, ${A.u1}, ${A.u2}, current_date, current_date, ${A.u1}) returning id`;
      const [mine] = await tx`select count(*)::int as n from user_delegations where id = ${d.id}`;
      expect(mine.n).toBe(1);
      await tx`select set_config('app.org_id', ${B.org}, true)`;
      const [theirs] = await tx`select count(*)::int as n from user_delegations where id = ${d.id}`;
      expect(theirs.n).toBe(0);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });

    await expect(
      app.begin(async (tx) => {
        await tx`select set_config('app.org_id', ${B.org}, true)`;
        await tx`insert into user_delegations (organization_id, delegator_id, delegate_id, starts_on, ends_on, created_by)
                 values (${A.org}, ${A.u1}, ${A.u2}, current_date, current_date, ${A.u1})`;
      }),
    ).rejects.toThrow(/row-level security/);
  });

  it("CHECKs: no self-delegation, end ≥ start", async () => {
    const [u] = await owner`select id, organization_id as org from users order by created_at limit 1`;
    await expect(owner`insert into user_delegations (organization_id, delegator_id, delegate_id, starts_on, ends_on, created_by)
                       values (${u.org}, ${u.id}, ${u.id}, current_date, current_date, ${u.id})`).rejects.toThrow(/user_delegations_not_self/);
    const [v] = await owner`select id from users where organization_id = ${u.org} and id <> ${u.id} limit 1`;
    await expect(owner`insert into user_delegations (organization_id, delegator_id, delegate_id, starts_on, ends_on, created_by)
                       values (${u.org}, ${u.id}, ${v.id}, current_date, current_date - 1, ${u.id})`).rejects.toThrow(/user_delegations_dates/);
  });
});

describe("RLS: wordsearch_submissions (RM-10)", () => {
  const ROLLBACK = new Error("probe rollback");

  it("an org sees its own submission, another org neither sees nor writes it", async () => {
    const orgs = await owner`select organization_id as org, min(id::text)::uuid as uid
                             from users group by organization_id order by min(created_at) limit 2`;
    expect(orgs.length).toBe(2);
    const [A, B] = orgs.map((r) => ({ org: r.org as string, uid: r.uid as string }));
    await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${A.org}, true)`;
      const [p] = await tx`insert into wordsearch_puzzles (organization_id, title, grid_rows, grid_cols, language, status,
                             word_source, grid_letters, created_by)
                           values (${A.org}, 'rls probe', 5, 5, 'en', 'collecting', 'collect', '[]'::jsonb, ${A.uid}) returning id`;
      const [s] = await tx`insert into wordsearch_submissions (organization_id, puzzle_id, user_id, word, word_normalized)
                           values (${A.org}, ${p.id}, ${A.uid}, 'probe', 'PROBE') returning id`;
      const [mine] = await tx`select count(*)::int as n from wordsearch_submissions where id = ${s.id}`;
      expect(mine.n).toBe(1);
      await tx`select set_config('app.org_id', ${B.org}, true)`;
      const [theirs] = await tx`select count(*)::int as n from wordsearch_submissions where id = ${s.id}`;
      expect(theirs.n).toBe(0);
      await expect(
        tx.savepoint((sp) => sp`insert into wordsearch_submissions (organization_id, puzzle_id, user_id, word, word_normalized)
                                values (${A.org}, ${p.id}, ${A.uid}, 'other', 'OTHER')`),
      ).rejects.toThrow(/row-level security/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });
});

/** RM-01a: plans → items → collaborators / fulfillments, each row only inside its own org. */
describe("RLS: plans / plan_items / fulfillments (RM-01a)", () => {
  const ROLLBACK = new Error("probe rollback");

  it("an org sees its own plan rows, another org neither sees nor writes them", async () => {
    const orgs = await owner`select organization_id as org, min(id::text)::uuid as uid
                             from users group by organization_id order by min(created_at) limit 2`;
    expect(orgs.length).toBe(2);
    const [A, B] = orgs.map((r) => ({ org: r.org as string, uid: r.uid as string }));
    await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${A.org}, true)`;
      const [p] = await tx`insert into plans (organization_id, title, period_type, period_year, start_date, end_date, created_by)
                           values (${A.org}, 'rls probe', 'yearly', 2026, '2026-01-01', '2026-12-31', ${A.uid}) returning id`;
      const [i] = await tx`insert into plan_items (organization_id, plan_id, title, owner_id)
                           values (${A.org}, ${p.id}, 'probe item', ${A.uid}) returning id`;
      await tx`insert into plan_item_collaborators (organization_id, plan_item_id, user_id) values (${A.org}, ${i.id}, ${A.uid})`;
      const [f] = await tx`insert into fulfillments (organization_id, plan_item_id, percentage, reported_by)
                           values (${A.org}, ${i.id}, 50, ${A.uid}) returning id`;
      const [mine] = await tx`select (select count(*) from plans where id = ${p.id})::int + (select count(*) from plan_items where id = ${i.id})::int
                                 + (select count(*) from plan_item_collaborators where plan_item_id = ${i.id})::int
                                 + (select count(*) from fulfillments where id = ${f.id})::int as n`;
      expect(mine.n).toBe(4);
      await tx`select set_config('app.org_id', ${B.org}, true)`;
      const [theirs] = await tx`select (select count(*) from plans where id = ${p.id})::int + (select count(*) from plan_items where id = ${i.id})::int
                                   + (select count(*) from plan_item_collaborators where plan_item_id = ${i.id})::int
                                   + (select count(*) from fulfillments where id = ${f.id})::int as n`;
      expect(theirs.n).toBe(0);
      await expect(
        tx.savepoint((sp) => sp`insert into fulfillments (organization_id, plan_item_id, percentage, reported_by)
                                values (${A.org}, ${i.id}, 10, ${A.uid})`),
      ).rejects.toThrow(/row-level security/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });

  it("CHECKs and one open report per item", async () => {
    const [u] = await owner`select id, organization_id as org from users order by created_at limit 1`;
    await owner.begin(async (tx) => {
      await expect(tx.savepoint((sp) => sp`insert into plans (organization_id, title, period_type, period_year, start_date, end_date, created_by)
        values (${u.org}, 'x', 'yearly', 2026, '2026-12-31', '2026-01-01', ${u.id})`)).rejects.toThrow(/plans_dates/);
      const [p] = await tx`insert into plans (organization_id, title, period_type, period_year, start_date, end_date, created_by)
                           values (${u.org}, 'x', 'yearly', 2026, '2026-01-01', '2026-12-31', ${u.id}) returning id`;
      await expect(tx.savepoint((sp) => sp`insert into plan_items (organization_id, plan_id, title, weight)
        values (${u.org}, ${p.id}, 'w', 101)`)).rejects.toThrow(/plan_items_weight_range/);
      const [i] = await tx`insert into plan_items (organization_id, plan_id, title) values (${u.org}, ${p.id}, 'i') returning id`;
      await tx`insert into fulfillments (organization_id, plan_item_id, percentage, reported_by, status) values (${u.org}, ${i.id}, 10, ${u.id}, 'submitted')`;
      await expect(tx.savepoint((sp) => sp`insert into fulfillments (organization_id, plan_item_id, percentage, reported_by)
        values (${u.org}, ${i.id}, 20, ${u.id})`)).rejects.toThrow(/fulfillments_one_open_per_item/);
      await tx`insert into fulfillments (organization_id, plan_item_id, percentage, reported_by, status) values (${u.org}, ${i.id}, 30, ${u.id}, 'approved')`;
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });
});

/** RM-01b: composite score config is per org; CHECKs keep weights / grade bands sane. */
describe("RLS: evaluation_criteria / grade_scale (RM-01b)", () => {
  const ROLLBACK = new Error("probe rollback");

  it("an org sees its own config, another org neither sees nor writes it", async () => {
    const orgs = await owner`select organization_id as org from users group by organization_id order by min(created_at) limit 2`;
    expect(orgs.length).toBe(2);
    const [A, B] = orgs.map((r) => r.org as string);
    await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${A}, true)`;
      await tx`delete from evaluation_criteria where organization_id = ${A}`;
      await tx`delete from grade_scale where organization_id = ${A}`;
      await tx`insert into evaluation_criteria (organization_id, key, weight) values (${A}, 'plan_fulfillment', 60), (${A}, 'meeting_assignments', 40)`;
      await tx`insert into grade_scale (organization_id, grade, min_score, max_score) values (${A}, 'A', 85, 100)`;
      const [mine] = await tx`select (select count(*) from evaluation_criteria where organization_id = ${A})::int
                                   + (select count(*) from grade_scale where organization_id = ${A})::int as n`;
      expect(mine.n).toBe(3);
      await tx`select set_config('app.org_id', ${B}, true)`;
      const [theirs] = await tx`select (select count(*) from evaluation_criteria where organization_id = ${A})::int
                                     + (select count(*) from grade_scale where organization_id = ${A})::int as n`;
      expect(theirs.n).toBe(0);
      await expect(tx.savepoint((sp) => sp`insert into grade_scale (organization_id, grade, min_score, max_score) values (${A}, 'B', 70, 84)`))
        .rejects.toThrow(/row-level security/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });

  it("CHECKs: weight range, key list, band order, letter list", async () => {
    const [u] = await owner`select organization_id as org from users order by created_at limit 1`;
    await owner.begin(async (tx) => {
      await expect(tx.savepoint((sp) => sp`insert into evaluation_criteria (organization_id, key, weight) values (${u.org}, 'kpi', 10)`)).rejects.toThrow(/evaluation_criteria_key_check/);
      await expect(tx.savepoint((sp) => sp`insert into evaluation_criteria (organization_id, key, weight) values (${u.org}, 'plan_fulfillment', 120)`)).rejects.toThrow(/evaluation_criteria_weight_range/);
      await expect(tx.savepoint((sp) => sp`insert into grade_scale (organization_id, grade, min_score, max_score) values (${u.org}, 'A', 95, 90)`)).rejects.toThrow(/grade_scale_range/);
      await expect(tx.savepoint((sp) => sp`insert into grade_scale (organization_id, grade, min_score, max_score) values (${u.org}, 'E', 0, 10)`)).rejects.toThrow(/grade_scale_grade_check/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });
});

/** RM-23: per-org module switches are isolated per org; CHECK limits module_key. */
describe("RLS: organization_modules (RM-23)", () => {
  const ROLLBACK = new Error("probe rollback");

  it("an org sees its own module rows, another org neither sees nor writes them", async () => {
    const orgs = await owner`select organization_id as org from users group by organization_id order by min(created_at) limit 2`;
    expect(orgs.length).toBe(2);
    const [A, B] = orgs.map((r) => r.org as string);
    await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${A}, true)`;
      await tx`delete from organization_modules where organization_id = ${A}`;
      await tx`insert into organization_modules (organization_id, module_key, is_enabled) values (${A}, 'quiz', false)`;
      const [mine] = await tx`select count(*)::int as n from organization_modules where organization_id = ${A}`;
      expect(mine.n).toBe(1);
      await tx`select set_config('app.org_id', ${B}, true)`;
      const [theirs] = await tx`select count(*)::int as n from organization_modules where organization_id = ${A}`;
      expect(theirs.n).toBe(0);
      await expect(tx.savepoint((sp) => sp`insert into organization_modules (organization_id, module_key, is_enabled) values (${A}, 'feed', false)`))
        .rejects.toThrow(/row-level security/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });

  it("CHECK: module_key must be a known module; (org, key) is unique", async () => {
    const [u] = await owner`select organization_id as org from users order by created_at limit 1`;
    await owner.begin(async (tx) => {
      await expect(tx.savepoint((sp) => sp`insert into organization_modules (organization_id, module_key, is_enabled) values (${u.org}, 'hr', false)`)).rejects.toThrow(/organization_modules_module_key_check/);
      await tx`insert into organization_modules (organization_id, module_key, is_enabled) values (${u.org}, 'quiz', false) on conflict do nothing`;
      await expect(tx.savepoint((sp) => sp`insert into organization_modules (organization_id, module_key, is_enabled) values (${u.org}, 'quiz', true)`)).rejects.toThrow(/organization_modules_org_key_unique/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });
});

/** MP-01: attendance tables are RLS-enforced; punches isolated per org; CHECK/UNIQUE hold. */
describe("RLS: attendance tables (MP-01)", () => {
  const ROLLBACK = new Error("probe rollback");
  const TABLES = ["attendance_settings", "attendance_punches", "attendance_device_users", "attendance_import_batches", "attendance_corrections"];

  it("attendance tables have RLS enabled and forced", async () => {
    const rows = await owner`select relname, relrowsecurity, relforcerowsecurity from pg_class where relname = any(${TABLES}) and relkind = 'r'`;
    expect(rows.map((r) => r.relname).sort()).toEqual([...TABLES].sort());
    for (const r of rows) {
      expect(r.relrowsecurity, r.relname).toBe(true);
      expect(r.relforcerowsecurity, r.relname).toBe(true);
    }
  });

  it("an org sees only its own punches, another org neither sees nor writes them", async () => {
    const orgs = await owner`select organization_id as org from users group by organization_id order by min(created_at) limit 2`;
    expect(orgs.length).toBe(2);
    const [A, B] = orgs.map((r) => r.org as string);
    const [uA] = await owner`select id from users where organization_id = ${A} limit 1`;
    await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${A}, true)`;
      await tx`insert into attendance_punches (organization_id, user_id, punched_at, source) values (${A}, ${uA.id}, '2026-12-01T01:00:00Z', 'web')`;
      const [mine] = await tx`select count(*)::int as n from attendance_punches where organization_id = ${A}`;
      expect(mine.n).toBe(1);
      await expect(tx.savepoint((sp) => sp`insert into attendance_punches (organization_id, user_id, punched_at, source) values (${A}, ${uA.id}, '2026-12-01T01:00:00Z', 'web')`))
        .rejects.toThrow(/attendance_punches_user_time_source_unique/);
      await expect(tx.savepoint((sp) => sp`insert into attendance_punches (organization_id, user_id, punched_at, source) values (${A}, ${uA.id}, '2026-12-01T02:00:00Z', 'bogus')`))
        .rejects.toThrow(/attendance_punches_source_check/);
      await tx`select set_config('app.org_id', ${B}, true)`;
      const [theirs] = await tx`select count(*)::int as n from attendance_punches where organization_id = ${A}`;
      expect(theirs.n).toBe(0);
      await expect(tx.savepoint((sp) => sp`insert into attendance_punches (organization_id, user_id, punched_at, source) values (${A}, ${uA.id}, '2026-12-01T03:00:00Z', 'web')`))
        .rejects.toThrow(/row-level security/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });

  it("organization_modules accepts the 'attendance' module key", async () => {
    const [u] = await owner`select organization_id as org from users order by created_at limit 1`;
    await owner.begin(async (tx) => {
      await tx`insert into organization_modules (organization_id, module_key, is_enabled) values (${u.org}, 'attendance', false) on conflict do nothing`;
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });
});

/** MP-17: business trips are RLS-enforced and isolated per org; CHECKs hold. */
describe("RLS: business trips (MP-17)", () => {
  const ROLLBACK = new Error("probe rollback");
  const TABLES = ["business_trips", "business_trip_members", "business_trip_attachments"];

  it("trip tables have RLS enabled and forced", async () => {
    const rows = await owner`select relname, relrowsecurity, relforcerowsecurity from pg_class where relname = any(${TABLES}) and relkind = 'r'`;
    expect(rows.map((r) => r.relname).sort()).toEqual([...TABLES].sort());
    for (const r of rows) {
      expect(r.relrowsecurity, r.relname).toBe(true);
      expect(r.relforcerowsecurity, r.relname).toBe(true);
    }
  });

  it("another org neither sees nor writes a trip; dates and status are checked", async () => {
    const orgs = await owner`select organization_id as org from users group by organization_id order by min(created_at) limit 2`;
    expect(orgs.length).toBe(2);
    const [A, B] = orgs.map((r) => r.org as string);
    const [uA] = await owner`select id from users where organization_id = ${A} limit 1`;
    await app.begin(async (tx) => {
      const add = (sp: typeof tx, end: string, status = "pending") =>
        sp`insert into business_trips (organization_id, requested_by, destination, purpose, start_date, end_date, status) values (${A}, ${uA.id}, 'x', 'x', '2031-05-05', ${end}, ${status})`;
      await tx`select set_config('app.org_id', ${A}, true)`;
      await add(tx, "2031-05-06");
      const [mine] = await tx`select count(*)::int as n from business_trips where start_date = '2031-05-05'`;
      expect(mine.n).toBe(1);
      await expect(tx.savepoint((sp) => add(sp as unknown as typeof tx, "2031-05-04"))).rejects.toThrow(/business_trips_dates_check/);
      await expect(tx.savepoint((sp) => add(sp as unknown as typeof tx, "2031-05-06", "bogus"))).rejects.toThrow(/business_trips_status_check/);
      await tx`select set_config('app.org_id', ${B}, true)`;
      const [theirs] = await tx`select count(*)::int as n from business_trips where start_date = '2031-05-05'`;
      expect(theirs.n).toBe(0);
      await expect(tx.savepoint((sp) => add(sp as unknown as typeof tx, "2031-05-06"))).rejects.toThrow(/row-level security/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });
});

/** MP-18: policy tables are RLS-enforced and isolated per org; content, target and draft rules hold in the DB. */
describe("RLS: policies (MP-18)", () => {
  const ROLLBACK = new Error("probe rollback");
  const TABLES = ["policies", "policy_versions", "policy_targets", "policy_acks"];

  it("policy tables have RLS enabled and forced", async () => {
    const rows = await owner`select relname, relrowsecurity, relforcerowsecurity from pg_class where relname = any(${TABLES}) and relkind = 'r'`;
    expect(rows.map((r) => r.relname).sort()).toEqual([...TABLES].sort());
    for (const r of rows) expect([r.relrowsecurity, r.relforcerowsecurity], r.relname).toEqual([true, true]);
  });

  it("another org neither sees nor writes; empty publish, bad target and a second draft are refused", async () => {
    const orgs = await owner`select organization_id as org from users group by organization_id order by min(created_at) limit 2`;
    const [A, B] = orgs.map((r) => r.org as string);
    await app.begin(async (tx) => {
      const probe = (run: (sp: typeof tx) => Promise<unknown>) => tx.savepoint((sp) => run(sp as unknown as typeof tx));
      await tx`select set_config('app.org_id', ${A}, true)`;
      const [p] = await tx`insert into policies (organization_id, title, code) values (${A}, 'probe', 'E2E-PROBE') returning id`;
      const draft = (sp: typeof tx, no: number) => sp`insert into policy_versions (organization_id, policy_id, version_no, effective_date) values (${A}, ${p.id}, ${no}, '2031-01-01')`;
      await draft(tx, 1);
      await expect(probe((sp) => draft(sp, 2))).rejects.toThrow(/policy_versions_one_draft_unique/);
      await expect(probe((sp) => sp`update policy_versions set published_at = now() where policy_id = ${p.id}`)).rejects.toThrow(/policy_versions_content_check/);
      await expect(probe((sp) => sp`insert into policy_targets (organization_id, policy_id, target_type) values (${A}, ${p.id}, 'unit')`)).rejects.toThrow(/policy_targets_ref_check/);
      await expect(probe((sp) => sp`insert into policies (organization_id, title, code) values (${A}, 'x', 'E2E-PROBE')`)).rejects.toThrow(/policies_org_code_unique/);
      await tx`select set_config('app.org_id', ${B}, true)`;
      expect((await tx`select 1 from policies where id = ${p.id}`).length).toBe(0);
      await expect(probe((sp) => sp`insert into policies (organization_id, title) values (${A}, 'x')`)).rejects.toThrow(/row-level security/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });
});

/** MP-19: petition tables are RLS-enforced and isolated per org; numbering and answer rules hold in the DB. */
describe("RLS: petitions (MP-19)", () => {
  const ROLLBACK = new Error("probe rollback");
  const TABLES = ["petition_settings", "petition_topics", "petitions", "petition_events", "petition_attachments"];

  it("petition tables have RLS enabled and forced", async () => {
    const rows = await owner`select relname, relrowsecurity, relforcerowsecurity from pg_class where relname = any(${TABLES}) and relkind = 'r'`;
    expect(rows.map((r) => r.relname).sort()).toEqual([...TABLES].sort());
    for (const r of rows) expect([r.relrowsecurity, r.relforcerowsecurity], r.relname).toEqual([true, true]);
  });

  it("another org neither sees nor writes; a repeated number and an empty answer are refused", async () => {
    const orgs = await owner`select organization_id as org, min(id::text) as uid from users group by organization_id order by min(created_at) limit 2`;
    const [A, B] = orgs.map((r) => r.org as string);
    const uid = orgs[0].uid as string;
    await app.begin(async (tx) => {
      const probe = (run: (sp: typeof tx) => Promise<unknown>) => tx.savepoint((sp) => run(sp as unknown as typeof tx));
      await tx`select set_config('app.org_id', ${A}, true)`;
      const add = (sp: typeof tx) => sp`insert into petitions (organization_id, seq_year, seq_no, kind, channel, subject, body, received_at, due_date, original_due_date, registered_by)
        values (${A}, 2001, 1, 'request', 'phone', 'probe', 'x', '2001-01-01', '2001-01-31', '2001-01-31', ${uid}) returning id`;
      const [p] = await add(tx);
      await expect(probe(add)).rejects.toThrow(/petitions_org_year_no_unique/);
      await expect(probe((sp) => sp`update petitions set status = 'answered' where id = ${p.id}`)).rejects.toThrow(/petitions_answer_check/);
      await tx`select set_config('app.org_id', ${B}, true)`;
      expect((await tx`select 1 from petitions where id = ${p.id}`).length).toBe(0);
      await expect(probe(add)).rejects.toThrow(/row-level security/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });
});

/** MP-22: safety tables are RLS-enforced and isolated per org. */
describe("RLS: safety (MP-22)", () => {
  const ROLLBACK = new Error("probe rollback");
  const TABLES = ["hse_reports", "hse_injuries", "hse_actions", "hse_photos", "hse_events", "hse_checklists", "hse_checklist_items", "hse_inspections", "hse_inspection_answers"];

  it("safety tables have RLS enabled and forced", async () => {
    const rows = await owner`select relname, relrowsecurity, relforcerowsecurity from pg_class where relname = any(${TABLES}) and relkind = 'r'`;
    expect(rows.map((r) => r.relname).sort()).toEqual([...TABLES].sort());
    for (const r of rows) expect([r.relrowsecurity, r.relforcerowsecurity], r.relname).toEqual([true, true]);
  });

  it("another org neither sees nor writes reports and injuries", async () => {
    const orgs = await owner`select organization_id as org, min(id::text) as uid from users group by organization_id order by min(created_at) limit 2`;
    const [A, B] = orgs.map((r) => r.org as string);
    const uid = orgs[0].uid as string;
    await app.begin(async (tx) => {
      const probe = (run: (sp: typeof tx) => Promise<unknown>) => tx.savepoint((sp) => run(sp as unknown as typeof tx));
      await tx`select set_config('app.org_id', ${A}, true)`;
      const [r] = await tx`insert into hse_reports (organization_id, seq_year, seq_no, kind, severity, location, occurred_on, description, reported_by)
        values (${A}, 2001, 1, 'accident', 'low', 'probe', '2001-01-01', 'x', ${uid}) returning id`;
      const hurt = (sp: typeof tx) => sp`insert into hse_injuries (organization_id, report_id, person_name, degree, description) values (${A}, ${r.id}, 'x', 'light', 'x')`;
      await hurt(tx);
      await tx`select set_config('app.org_id', ${B}, true)`;
      expect((await tx`select 1 from hse_reports where id = ${r.id}`).length).toBe(0);
      expect((await tx`select 1 from hse_injuries where report_id = ${r.id}`).length).toBe(0);
      await expect(probe(hurt)).rejects.toThrow(/row-level security/);
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
  });
});
