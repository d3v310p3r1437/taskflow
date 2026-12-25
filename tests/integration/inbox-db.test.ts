/** «Танаас хүлээж буй» against the real dev DB (RLS via asOrg): own work, decisions in scope, switched-off modules. */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asOrg } from "@/db/org-routing";
import { loadInbox, type InboxViewer } from "@/lib/inbox/load";
import { MODULE_KEYS, type ModuleKey } from "@/lib/modules/registry";

const ownerUrl = process.env.DATABASE_URL!;
{
  const u = new URL(ownerUrl);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
}
const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });

const NONE = { all: false, unitIds: new Set<string>() };
let orgId = "", unit = "", me = "", other = "";

const inbox = async (over: Partial<InboxViewer> = {}) => {
  const items = await asOrg(orgId, () => loadInbox({ orgId, userId: me, modules: new Set(MODULE_KEYS), decidesLeave: false, trips: NONE, attendance: NONE, ...over }));
  return Object.fromEntries(items.map((i) => [i.key, [i.count, i.overdue]]));
};
const task = (to: string, by: string, status: string, due: string | null) =>
  sql`insert into tasks (organization_id, title, assigned_to, assigned_by, status, batch_id, due_date) values (${orgId}, 'E2E·inbox', ${to}, ${by}, ${status}, ${randomUUID()}, ${due})`;

beforeAll(async () => {
  [{ id: orgId }] = await sql`select id from organizations where slug = 'taskflow-demo'` as unknown as [{ id: string }];
  const mk = async (k: string) => (await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
    values (${orgId}, ${"E2E·inbox " + k}, 'Ажилтан', ${`e2e.inbox.${Date.now()}.${k}@test.local`}, ${k}, true) returning id`)[0].id as string;
  me = await mk("me");
  other = await mk("other");
  unit = (await sql`insert into org_units (organization_id, name) values (${orgId}, 'E2E·inbox') returning id`)[0].id;
  await sql`insert into user_org_units (user_id, org_unit_id, is_primary) values (${me}, ${unit}, true), (${other}, ${unit}, true)`;
  await task(me, other, "new", "2020-01-01");
  await task(me, other, "returned", null);
  await task(me, other, "closed", null);
  await task(other, me, "submitted", null);
  await task(other, me, "new", null);
  for (const u of [me, other]) await sql`insert into attendance_corrections (organization_id, user_id, work_date, requested_in, reason) values (${orgId}, ${u}, '2026-01-05', '2026-01-05T09:00:00+08:00', 'E2E·inbox')`;
});

afterAll(async () => {
  const ids = [me, other].filter(Boolean);
  if (ids.length) {
    await sql`delete from tasks where assigned_to in ${sql(ids)}`;
    await sql`delete from attendance_corrections where user_id in ${sql(ids)}`;
    await sql`delete from user_org_units where user_id in ${sql(ids)}`;
    await sql`delete from users where id in ${sql(ids)}`;
  }
  if (unit) await sql`delete from org_units where id = ${unit}`;
  await sql.end();
});

describe("loadInbox", () => {
  it("counts my open and overdue tasks and the ones waiting for my check; an employee gets no decisions", async () => {
    const r = await inbox();
    expect(r.tasks).toEqual([2, 1]);
    expect(r.taskReview).toEqual([1, 0]);
    for (const k of ["leave", "trips", "corrections"]) expect(r[k], k).toBeUndefined();
  });

  it("a unit manager sees the unit's corrections, never their own", async () => {
    expect((await inbox({ attendance: { all: false, unitIds: new Set([unit]) } })).corrections).toEqual([1, 0]);
  });

  it("a switched-off module disappears", async () => {
    const modules = new Set<ModuleKey>(MODULE_KEYS.filter((k) => k !== "tasks" && k !== "attendance"));
    const r = await inbox({ modules, attendance: { all: true, unitIds: new Set() } });
    expect(r.tasks ?? r.taskReview ?? r.corrections).toBeUndefined();
  });
});
