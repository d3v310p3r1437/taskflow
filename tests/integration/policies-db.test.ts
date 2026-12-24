/** MP-18 policies against the real dev DB (RLS stage 3 via asOrg). */
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asOrg } from "@/db/org-routing";
import {
  ackPolicyCore, archivePolicyCore, claimPolicyReminder, createPolicyCore, getPolicyCore, getPolicyReport, getVersionFile,
  listMyPolicies, policyAudience, POLICY_ERRORS, publishPolicyCore, saveVersionCore, updatePolicyInfoCore,
} from "@/lib/policies/core";
import type { PolicyAccess } from "@/lib/policies/scope";
import { addDays } from "@/lib/attendance/dates";
import { ubToday } from "@/lib/utils/tz";
import { createPolicySchema, policyInfoSchema, policyVersionSchema } from "@/lib/validators/policies";

const ownerUrl = process.env.DATABASE_URL!;
{
  const u = new URL(ownerUrl);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
}
const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
const TODAY = ubToday();
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000);
const MANAGER: PolicyAccess = { manage: true, report: "all" }, PLAIN: PolicyAccess = { manage: false, report: null };
let orgId = "", otherOrg = "", unitA = "", unitSub = "", position = "", code = "";
const u = { boss: "", a: "", sub: "", driver: "", out: "" };
const files: string[] = [];

const form = (o: Record<string, unknown> = {}) => createPolicySchema.parse({
  title: "E2E·policy", code: "", category: "", ackDays: "7", everyone: false, unitIds: [unitA], positionIds: [], includeSubunits: true,
  body: "Нэгдүгээр зүйл", effectiveDate: TODAY, requiresAck: true, ...o,
});
const org = <T,>(f: () => Promise<T>) => asOrg(orgId, f);
const create = async (o?: Record<string, unknown>) => {
  const r = await org(() => createPolicyCore({ orgId, userId: u.boss, data: form(o) }));
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const publish = (id: string) => org(() => publishPolicyCore({ orgId, userId: u.boss, id }));
const draft = (id: string, o: Record<string, unknown> = {}) =>
  org(() => saveVersionCore({ orgId, userId: u.boss, policyId: id, data: policyVersionSchema.parse({ body: "Шинэ бичвэр", effectiveDate: TODAY, requiresAck: true, ...o }) }));
const mine = async (who: string, id: string, now?: Date) => (await org(() => listMyPolicies({ orgId, userId: who, now }))).find((p) => p.id === id);
const open = (who: string, id: string, access = PLAIN, asOrgId = orgId) => org(() => getPolicyCore({ orgId: asOrgId, userId: who, access }, id));
const ack = async (who: string, id: string, versionId?: string) =>
  org(async () => ackPolicyCore({ orgId, userId: who, policyId: id, versionId: versionId ?? (await getPolicyCore({ orgId, userId: who, access: PLAIN }, id))?.current?.id ?? id }));

beforeAll(async () => {
  [{ id: orgId }] = await sql`select id from organizations where slug = 'taskflow-demo'` as unknown as [{ id: string }];
  [{ id: otherOrg }] = await sql`select id from organizations where id <> ${orgId} order by created_at limit 1` as unknown as [{ id: string }];
  const s = Date.now();
  code = `E2E-${s}`;
  for (const k of Object.keys(u) as (keyof typeof u)[]) {
    [{ id: u[k] }] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
      values (${orgId}, ${"E2E·policy " + k}, 'Ажилтан', ${`e2e.policy.${s}.${k}@test.local`}, ${"E2E·policy " + k}, true) returning id` as unknown as [{ id: string }];
  }
  [{ id: unitA }] = await sql`insert into org_units (organization_id, name) values (${orgId}, 'E2E·policy A') returning id` as unknown as [{ id: string }];
  [{ id: unitSub }] = await sql`insert into org_units (organization_id, name, parent_id) values (${orgId}, 'E2E·policy sub', ${unitA}) returning id` as unknown as [{ id: string }];
  [{ id: position }] = await sql`insert into positions (organization_id, name) values (${orgId}, 'E2E·policy driver') returning id` as unknown as [{ id: string }];
  await sql`insert into user_org_units (user_id, org_unit_id, is_primary) values (${u.a}, ${unitA}, true), (${u.sub}, ${unitSub}, true)`;
});

afterAll(async () => {
  const ids = Object.values(u).filter(Boolean);
  await sql`delete from policies where organization_id = ${orgId} and title like 'E2E·policy%'`;
  await sql`delete from audit_logs where action = 'policy.reminded' and target_label like 'E2E·policy%'`;
  if (files.length) await sql`delete from uploads where storage_key in ${sql(files)}`;
  if (ids.length) {
    await sql`delete from user_org_units where user_id in ${sql(ids)}`;
    await sql`delete from users where id in ${sql(ids)}`;
  }
  if (position) await sql`delete from positions where id = ${position}`;
  for (const id of [unitSub, unitA].filter(Boolean)) await sql`delete from org_units where id = ${id}`;
  await sql.end();
});

describe("policies (MP-18)", () => {
  it("a draft is invisible to employees; publishing reaches the audience, sub-units included", async () => {
    const id = await create();
    expect(await open(u.a, id)).toBeNull();
    expect((await open(u.boss, id, MANAGER))!.draft?.versionNo).toBe(1);
    expect(await publish(id)).toMatchObject({ ok: true, versionNo: 1 });
    expect((await org(() => policyAudience(orgId, id))).sort()).toEqual([u.a, u.sub].sort());
    expect(await mine(u.sub, id)).toMatchObject({ status: "pending", dueDate: addDays(TODAY, 7) });
    expect(await mine(u.out, id)).toBeUndefined();
    expect(await open(u.out, id)).toBeNull();
    expect(await open(u.boss, id, MANAGER, otherOrg)).toBeNull();
  });

  it("acknowledging: once, only the version in force, only a concerned person", async () => {
    const id = await create();
    await publish(id);
    const v1 = (await open(u.a, id))!.current!.id;
    expect(await ack(u.out, id, v1)).toMatchObject({ ok: false, error: POLICY_ERRORS.notFound });
    const twice = await Promise.all([ack(u.a, id, v1), ack(u.a, id, v1)]);
    expect(twice.map((r) => r.ok && r.first).sort()).toEqual([false, true]);
    expect((await mine(u.a, id))!.status).toBe("acked");

    await draft(id, { requiresAck: false });
    await publish(id);
    expect((await mine(u.a, id))!.status).toBe("acked"); // the earlier one still counts
    await draft(id);
    await publish(id);
    expect((await mine(u.a, id))!.status).toBe("pending");
    expect(await ack(u.a, id, v1)).toMatchObject({ ok: false, error: POLICY_ERRORS.staleVersion });
    expect((await ack(u.a, id)).ok).toBe(true);
    const d = (await open(u.a, id))!;
    expect(d.history.map((h) => [h.versionNo, !!h.ackedAt])).toEqual([[3, true], [2, false], [1, true]]);
    expect(d.draft).toBeNull();
  });

  it("a future version waits for its day", async () => {
    const id = await create();
    await publish(id);
    await ack(u.a, id);
    await draft(id, { effectiveDate: addDays(TODAY, 5) });
    await publish(id);
    const d = (await open(u.a, id))!;
    expect([d.current?.versionNo, d.upcoming?.versionNo, d.mine?.status]).toEqual([1, 2, "acked"]);
    expect((await mine(u.a, id, inDays(5)))!.status).toBe("pending");
    expect((await mine(u.a, id, inDays(20)))!.status).toBe("overdue");
  });

  it("simultaneous publishing makes one version; a published version cannot be edited; archive is final", async () => {
    const id = await create();
    const r = await Promise.all([publish(id), publish(id)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.find((x) => !x.ok)).toMatchObject({ error: POLICY_ERRORS.noDraft });
    await Promise.all([draft(id, { body: "x" }), draft(id, { body: "y" })]);
    const rows = await sql`select version_no, body, published_at is not null as pub from policy_versions where policy_id = ${id} order by version_no`;
    expect(rows.map((x) => [x.version_no, x.pub])).toEqual([[1, true], [2, false]]);
    expect(rows[0].body).toBe("Нэгдүгээр зүйл");
    expect((await org(() => archivePolicyCore({ orgId, id }))).ok).toBe(true);
    expect(await open(u.a, id)).toBeNull();
    expect(await draft(id)).toMatchObject({ ok: false, error: POLICY_ERRORS.archived });
    expect(await publish(id)).toMatchObject({ ok: false, error: POLICY_ERRORS.archived });
  });

  it("publishing needs content and an audience; the code is unique; a foreign unit is refused and rolls back", async () => {
    const empty = await create({ body: "" });
    expect(await publish(empty)).toMatchObject({ ok: false, error: POLICY_ERRORS.noContent });
    const nobody = await create({ unitIds: [] });
    expect(await publish(nobody)).toMatchObject({ ok: false, error: POLICY_ERRORS.noTarget });
    const first = await create({ code });
    const dup = await org(() => createPolicyCore({ orgId, userId: u.boss, data: form({ code }) }));
    expect(dup).toMatchObject({ ok: false, field: "code" });
    const [foreign] = await sql`select id from org_units where organization_id = ${otherOrg} limit 1`;
    if (foreign) {
      const bad = await org(() => updatePolicyInfoCore({ orgId, id: first, data: policyInfoSchema.parse({ ...form({ title: "E2E·policy changed" }), unitIds: [foreign.id] }) }));
      expect(bad).toMatchObject({ ok: false, error: POLICY_ERRORS.badTarget });
      expect((await open(u.boss, first, MANAGER))!.title).toBe("E2E·policy");
    }
  });

  it("the audience is dynamic; a target that stays keeps its date", async () => {
    const id = await create();
    await publish(id);
    await sql`update policy_targets set created_at = now() - interval '40 days' where policy_id = ${id}`;
    const change = (o: Record<string, unknown>) => org(() => updatePolicyInfoCore({ orgId, id, data: policyInfoSchema.parse(form(o)) }));
    expect((await change({ positionIds: [position] })).ok).toBe(true);
    const [kept] = await sql`select created_at < now() - interval '30 days' as old from policy_targets where policy_id = ${id} and target_type = 'unit'`;
    expect(kept.old).toBe(true);
    expect(await mine(u.driver, id)).toBeUndefined();
    await sql`insert into user_org_units (user_id, org_unit_id, position_id, is_primary) select ${u.driver}, id, ${position}, true from org_units where organization_id = ${orgId} and id not in (${unitA}, ${unitSub}) limit 1`;
    expect((await mine(u.driver, id))!.status).toBe("pending");
    expect(await change({ unitIds: [], positionIds: [] })).toMatchObject({ ok: false, error: POLICY_ERRORS.noTarget });
  });

  it("report: totals, unit scope; a reminder goes once in ten minutes and skips those done", async () => {
    const id = await create();
    await publish(id);
    await ack(u.a, id);
    const report = (scope: PolicyAccess["report"], now?: Date) => org(() => getPolicyReport({ orgId, report: scope, now }, id));
    expect((await report("all"))!.totals).toMatchObject({ acked: 1, pending: 1, overdue: 0 });
    expect((await report("all", inDays(30)))!.rows.map((r) => [r.userId, r.status])).toEqual([[u.sub, "overdue"], [u.a, "acked"]]);
    expect((await report(new Set([unitSub])))!.rows.map((r) => r.userId)).toEqual([u.sub]);
    expect(await report(new Set())).toBeNull();
    expect(await report(null)).toBeNull();
    const remind = () => org(() => claimPolicyReminder({ orgId, userId: u.boss, userName: "boss", id }));
    const both = await Promise.all([remind(), remind()]);
    const sent = both.filter((r) => r.ok);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ userIds: [u.sub] });
  });

  it("a file must be the editor's own fresh upload; only readers of the policy get it", async () => {
    const mk = async (owner: string) => {
      const key = `policies/${orgId}/${crypto.randomUUID()}.pdf`;
      files.push(key);
      await sql`insert into uploads (organization_id, uploader_id, module, storage_key, mime_type, size_bytes) values (${orgId}, ${owner}, 'policies', ${key}, 'application/pdf', 10)`;
      return `/uploads/${key}`;
    };
    const foreign = await org(async () => createPolicyCore({ orgId, userId: u.boss, data: form({ fileUrl: await mk(u.a), fileName: "a.pdf" }) }));
    expect(foreign).toMatchObject({ ok: false, error: POLICY_ERRORS.badFile });
    const fileUrl = await mk(u.boss);
    const id = await create({ fileUrl, fileName: "Журам.pdf", body: "" });
    expect((await draft(id, { fileUrl, fileName: "Журам.pdf", body: "" })).ok).toBe(true); // saving the draft again keeps its file
    const versionId = (await open(u.boss, id, MANAGER))!.draft!.id;
    const get = (who: string, access = PLAIN) => org(() => getVersionFile({ orgId, userId: who, access }, versionId));
    expect(await get(u.a)).toBeNull();
    await publish(id);
    expect(await get(u.a)).toEqual({ fileUrl, fileName: "Журам.pdf" });
    expect(await get(u.out)).toBeNull();
  });
});
