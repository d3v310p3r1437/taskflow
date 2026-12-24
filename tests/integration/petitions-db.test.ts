/** MP-19 petitions against the real dev DB (RLS stage 3 via asOrg). */
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asOrg } from "@/db/org-routing";
import {
  answerPetitionCore, assignOptions, assignPetitionCore, changePetitionDueCore, closePetitionCore, countMyPetitions, editPetitionCore, getPetitionCore,
  getPetitionFile, getPetitionReport, listPetitionsCore, petitionUnitManagers, PETITION_ERRORS, registerPetitionCore, rejectPetitionCore, reopenPetitionCore,
  savePetitionSettingsCore, savePetitionTopicCore, startPetitionCore,
} from "@/lib/petitions/core";
import type { PetitionAccess } from "@/lib/petitions/scope";
import { addDays } from "@/lib/attendance/dates";
import { ubToday } from "@/lib/utils/tz";
import { editPetitionSchema, registerPetitionSchema } from "@/lib/validators/petitions";

const ownerUrl = process.env.DATABASE_URL!;
{
  const u = new URL(ownerUrl);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
}
const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
const TODAY = ubToday();
const T = "E2E·petition";
let orgId = "", otherOrg = "", unitA = "", unitSub = "", unitB = "";
const u = { boss: "", clerk: "", emp: "", empB: "", chief: "", out: "" };
const files: string[] = [];
let savedSettings: Record<string, unknown>[] = [];

const NONE: PetitionAccess = { manage: false, register: false, unitIds: new Set() };
const MANAGER: PetitionAccess = { manage: true, register: true, unitIds: new Set() };
const CLERK: PetitionAccess = { ...NONE, register: true };
const chief = (): PetitionAccess => ({ ...NONE, unitIds: new Set([unitA, unitSub]) });

const org = <R,>(f: () => Promise<R>) => asOrg(orgId, f);
const form = (o: Record<string, unknown> = {}) => registerPetitionSchema.parse({
  kind: "complaint", channel: "written", topicId: "", subject: T, body: "Агуулга", citizenName: "Иргэн Нууц", citizenPhone: "99112233", citizenAddress: "Хаяг-Нууц",
  subjectUserId: "", receivedAt: TODAY, dueDate: addDays(TODAY, 10), ...o,
});
const register = (o?: Record<string, unknown>) => org(() => registerPetitionCore({ orgId, userId: u.clerk, data: form(o) }));
const create = async (o?: Record<string, unknown>) => { const r = await register(o); if (!r.ok) throw new Error(r.error); return r.id; };
const boss = (id: string) => ({ orgId, userId: u.boss, access: MANAGER, id });
const as = (userId: string, access: PetitionAccess, id: string) => ({ orgId, userId, access, id });
const assign = (id: string, assigneeId?: string, orgUnitId?: string) => org(() => assignPetitionCore({ ...boss(id), assigneeId, orgUnitId }));
const open = (userId: string, access: PetitionAccess, id: string, inOrg = orgId) => org(() => getPetitionCore({ orgId: inOrg, userId, access }, id));
const statusOf = async (id: string) => (await sql`select status from petitions where id = ${id}`)[0].status;

beforeAll(async () => {
  [{ id: orgId }] = await sql`select id from organizations where slug = 'taskflow-demo'` as unknown as [{ id: string }];
  [{ id: otherOrg }] = await sql`select id from organizations where id <> ${orgId} order by created_at limit 1` as unknown as [{ id: string }];
  savedSettings = await sql`select * from petition_settings where organization_id = ${orgId}`;
  await sql`delete from petition_settings where organization_id = ${orgId}`;
  const s = Date.now();
  for (const k of Object.keys(u) as (keyof typeof u)[]) {
    [{ id: u[k] }] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
      values (${orgId}, ${`${T} ${k}`}, 'Ажилтан', ${`e2e.petition.${s}.${k}@test.local`}, ${`${T} ${k}`}, true) returning id` as unknown as [{ id: string }];
  }
  const unit = async (name: string, parent: string | null) => ((await sql`insert into org_units (organization_id, name, parent_id) values (${orgId}, ${`${T} ${name}`}, ${parent}) returning id`)[0].id as string);
  unitA = await unit("A", null); unitSub = await unit("sub", unitA); unitB = await unit("B", null);
  await sql`insert into user_org_units (user_id, org_unit_id, is_primary) values (${u.emp}, ${unitSub}, true), (${u.empB}, ${unitB}, true), (${u.chief}, ${unitA}, true)`;
});

afterAll(async () => {
  const ids = Object.values(u).filter(Boolean);
  await sql`delete from petitions where organization_id = ${orgId} and subject like ${T + "%"}`;
  await sql`delete from petition_topics where organization_id = ${orgId} and name like ${T + "%"}`;
  await sql`delete from petition_settings where organization_id = ${orgId}`;
  for (const r of savedSettings) await sql`insert into petition_settings ${sql(r)}`;
  if (files.length) await sql`delete from uploads where storage_key in ${sql(files)}`;
  if (ids.length) {
    await sql`delete from user_org_units where user_id in ${sql(ids)}`;
    await sql`delete from users where id in ${sql(ids)}`;
  }
  for (const id of [unitSub, unitA, unitB].filter(Boolean)) await sql`delete from org_units where id = ${id}`;
  await sql.end();
});

describe("petitions (MP-19)", () => {
  it("numbers stay unique and gapless when registered at the same moment", async () => {
    const out = await Promise.all(Array.from({ length: 8 }, () => register()));
    const nos = out.map((r) => (r.ok ? Number(r.number.split("-")[2]) : NaN)).sort((a, b) => a - b);
    expect(new Set(nos).size).toBe(8);
    expect(nos[7] - nos[0]).toBe(7);
    expect(out.every((r) => r.ok && r.number.startsWith(`ӨГ-${TODAY.slice(0, 4)}-`))).toBe(true);
  });

  it("the deadline is typed in until the organization sets one; afterwards the server computes it", async () => {
    expect(await register({ dueDate: "" })).toMatchObject({ ok: false, field: "dueDate", error: PETITION_ERRORS.dueRequired });
    expect(await register({ dueDate: addDays(TODAY, -1) })).toMatchObject({ ok: false, field: "dueDate" });
    expect(await register({ receivedAt: addDays(TODAY, 1), dueDate: addDays(TODAY, 5) })).toMatchObject({ ok: false, field: "receivedAt" });
    await org(() => savePetitionSettingsCore({ orgId, userId: u.boss, data: { dueDays: 12, dayMode: "calendar", warnDays: 12 } }));
    try {
      const id = await create({ dueDate: addDays(TODAY, 300) }); // a sent date is ignored
      expect(await open(u.boss, MANAGER, id)).toMatchObject({ dueDate: addDays(TODAY, 12), originalDueDate: addDays(TODAY, 12), signal: "soon" });
      await org(() => savePetitionSettingsCore({ orgId, userId: u.boss, data: { dueDays: 5, dayMode: "working", warnDays: 0 } }));
      expect((await open(u.boss, MANAGER, await create()))!.dueDate >= addDays(TODAY, 7)).toBe(true); // five working days span a weekend
      expect(await open(u.boss, MANAGER, id)).toMatchObject({ dueDate: addDays(TODAY, 12) }); // earlier petitions keep theirs
    } finally {
      await sql`delete from petition_settings where organization_id = ${orgId}`;
    }
  });

  it("citizen data: manager, its registrar and the assignee; nobody else, not even the unit manager", async () => {
    const id = await create();
    await assign(id, u.emp);
    for (const [who, access] of [[u.boss, MANAGER], [u.clerk, CLERK], [u.emp, NONE]] as const) {
      expect(await open(who, access, id)).toMatchObject({ personalVisible: true, citizenPhone: "99112233" });
    }
    const seen = await open(u.chief, chief(), id);
    expect(seen).toMatchObject({ personalVisible: false, citizenName: null, attachments: [], unit: `${T} sub` });
    expect(JSON.stringify(seen)).not.toMatch(/Нууц|99112233/);
    expect(await open(u.out, NONE, id)).toBeNull();
    expect(await open(u.out, CLERK, id)).toBeNull(); // another clerk
    expect(await open(u.chief, { ...NONE, unitIds: new Set([unitB]) }, id)).toBeNull();
    expect(await open(u.boss, MANAGER, id, otherOrg)).toBeNull();
    for (const view of ["open", "all"] as const) {
      const rows = await org(() => listPetitionsCore({ orgId, userId: u.boss, access: MANAGER, view }));
      expect(rows.some((r) => r.id === id)).toBe(true);
      expect(JSON.stringify(rows)).not.toMatch(/Нууц|99112233/);
    }
    await assign(id, u.empB);
    expect(await open(u.emp, NONE, id)).toBeNull(); // handed on: the former assignee is out
  });

  it("the employee a complaint is about never gets it, on assigning or on a later edit", async () => {
    const id = await create({ subjectUserId: u.emp });
    expect(await assign(id, u.emp)).toMatchObject({ ok: false, field: "assigneeId", error: PETITION_ERRORS.aboutAssignee });
    expect(await assign(id, u.empB)).toMatchObject({ ok: true });
    const data = editPetitionSchema.parse({ ...form(), id, subjectUserId: u.empB });
    expect(await org(() => editPetitionCore({ ...boss(id), data }))).toMatchObject({ ok: false, field: "subjectUserId" });
    await expect(sql`update petitions set subject_user_id = assignee_id where id = ${id}`).rejects.toThrow(/petitions_subject_not_assignee_check/);
    // Neither the unit manager it is about …
    const about = await create({ subjectUserId: u.chief });
    await assign(about, undefined, unitA);
    expect(await open(u.chief, chief(), about)).toBeNull();
    expect((await org(() => listPetitionsCore({ orgId, userId: u.chief, access: chief(), view: "open" }))).map((r) => r.id)).not.toContain(about);
    // … nor a manager may decide it
    const own = await create({ subjectUserId: u.boss });
    await assign(own, u.emp);
    expect(await org(() => rejectPetitionCore({ ...boss(own), reason: "x" }))).toMatchObject({ ok: false, error: PETITION_ERRORS.notAllowed });
    expect(await org(() => answerPetitionCore({ ...boss(own), answer: "x", attachments: [] }))).toMatchObject({ ok: false });
  });

  it("a unit manager assigns only inside the unit", async () => {
    const id = await create();
    const mine = { ...as(u.chief, chief(), id) };
    expect(await org(() => assignPetitionCore({ ...mine, assigneeId: u.emp }))).toMatchObject({ ok: false, error: PETITION_ERRORS.notFound }); // not routed to the unit yet
    expect(await assign(id, undefined, unitA)).toMatchObject({ ok: true });
    expect(await org(() => assignPetitionCore({ ...mine, assigneeId: u.empB }))).toMatchObject({ ok: false, error: PETITION_ERRORS.outOfScope });
    expect(await org(() => assignPetitionCore({ ...mine, orgUnitId: unitB }))).toMatchObject({ ok: false, error: PETITION_ERRORS.outOfScope });
    expect(await org(() => assignPetitionCore({ ...mine, assigneeId: u.emp }))).toMatchObject({ ok: true, petition: { assigneeId: u.emp, orgUnitId: unitSub } });
    expect(await org(() => changePetitionDueCore({ ...mine, dueDate: addDays(TODAY, 40), reason: "x" }))).toMatchObject({ ok: false, error: PETITION_ERRORS.notAllowed });
    const o = await org(() => assignOptions(orgId, chief()));
    expect(o.people.map((p) => p.id).sort()).toEqual([u.emp, u.chief].sort());
    expect(o.units.map((x) => x.id).sort()).toEqual([unitA, unitSub].sort());
    expect(await org(() => petitionUnitManagers(orgId, unitA, null))).not.toContain(u.chief); // no role grants it here
  });

  it("whole path: assign → start → extend → answer → reopen → answer → close; the history keeps every step", async () => {
    const id = await create();
    const emp = as(u.emp, NONE, id);
    expect(await org(() => startPetitionCore(emp))).toMatchObject({ ok: false, error: PETITION_ERRORS.notFound });
    await assign(id, u.emp);
    expect(await assign(id, u.emp)).toMatchObject({ ok: false, error: PETITION_ERRORS.sameAssignee });
    expect(await org(() => countMyPetitions({ orgId, userId: u.emp, now: new Date(Date.now() + 11 * 86_400_000) }))).toMatchObject({ overdue: expect.any(Number) });
    expect(await org(() => startPetitionCore(emp))).toMatchObject({ ok: true });
    expect(await org(() => closePetitionCore(boss(id)))).toMatchObject({ ok: false, error: PETITION_ERRORS.notAllowed });
    expect(await org(() => changePetitionDueCore({ ...boss(id), dueDate: addDays(TODAY, 20), reason: "Лавлагаа хүлээж байна" }))).toMatchObject({ ok: true });
    expect(await org(() => answerPetitionCore({ ...emp, answer: "Анхны хариу", attachments: [] }))).toMatchObject({ ok: true });
    expect(await org(() => answerPetitionCore({ ...emp, answer: "Дахин", attachments: [] }))).toMatchObject({ ok: false }); // double click
    expect(await org(() => reopenPetitionCore({ ...boss(id), reason: "Дутуу" }))).toMatchObject({ ok: true });
    expect(await open(u.emp, NONE, id)).toMatchObject({ status: "in_progress", answeredAt: null, answerText: "Анхны хариу" });
    await org(() => answerPetitionCore({ ...emp, answer: "Бүрэн хариу", attachments: [] }));
    expect(await org(() => closePetitionCore(boss(id)))).toMatchObject({ ok: true });
    const p = (await open(u.boss, MANAGER, id))!;
    expect(p).toMatchObject({ status: "closed", dueDate: addDays(TODAY, 20), originalDueDate: addDays(TODAY, 10), signal: null });
    expect(p.events.map((e) => e.type)).toEqual(["closed", "answered", "reopened", "answered", "due_changed", "started", "assigned", "registered"]);
    expect(p.events.find((e) => e.type === "assigned")!.to).toContain("sub");
    expect(Object.values(p.actions).some(Boolean)).toBe(false);
  });

  it("rejecting needs the manager and is final; an edit is logged without the values", async () => {
    const id = await create();
    const data = editPetitionSchema.parse({ ...form({ citizenPhone: "88001122" }), id });
    expect(await org(() => editPetitionCore({ ...as(u.clerk, CLERK, id), data }))).toMatchObject({ ok: true });
    const [e] = await sql`select note from petition_events where petition_id = ${id} and type = 'edited'`;
    expect(e.note).toBe("Засварласан: иргэний утас");
    expect(await org(() => rejectPetitionCore({ ...as(u.clerk, CLERK, id), reason: "x" }))).toMatchObject({ ok: false });
    expect(await org(() => rejectPetitionCore({ ...boss(id), reason: "Өөр байгууллагын асуудал" }))).toMatchObject({ ok: true });
    expect(await statusOf(id)).toBe("rejected");
    expect(await assign(id, u.emp)).toMatchObject({ ok: false, error: PETITION_ERRORS.notAllowed });
  });

  it("attachments: only the registrar's own fresh upload; a bad one leaves no petition behind", async () => {
    const put = async (owner: string) => {
      const key = `petitions/${orgId}/${crypto.randomUUID()}.pdf`;
      files.push(key);
      await sql`insert into uploads (organization_id, uploader_id, module, storage_key, mime_type, size_bytes) values (${orgId}, ${owner}, 'petitions', ${key}, 'application/pdf', 10)`;
      return { fileUrl: `/uploads/${key}`, fileName: "скан.pdf" };
    };
    const count = async () => Number((await sql`select count(*) as n from petitions where organization_id = ${orgId}`)[0].n);
    const before = await count();
    expect(await register({ attachments: [await put(u.out)] })).toMatchObject({ ok: false, error: PETITION_ERRORS.badFile });
    expect(await count()).toBe(before);
    const id = await create({ attachments: [await put(u.clerk)] });
    await assign(id, u.emp);
    const [f] = (await open(u.emp, NONE, id))!.attachments;
    const file = (who: string, access: PetitionAccess) => org(() => getPetitionFile({ orgId, userId: who, access }, f.id));
    expect(await file(u.emp, NONE)).toMatchObject({ fileName: "скан.pdf" });
    expect([await file(u.chief, chief()), await file(u.out, NONE)]).toEqual([null, null]);
  });

  it("topics: unique per organization, a switched-off one is refused on registering", async () => {
    const save = (o: { id?: string; name: string; isActive: boolean }) => org(() => savePetitionTopicCore({ orgId, data: { id: undefined, ...o } }));
    const t = await save({ name: `${T} Зам`, isActive: true });
    if (!t.ok) throw new Error(t.error);
    expect(await save({ name: `${T} зам`, isActive: true })).toMatchObject({ ok: false, field: "name" });
    expect(await register({ topicId: t.id })).toMatchObject({ ok: true });
    await save({ id: t.id, name: `${T} Зам`, isActive: false });
    expect(await register({ topicId: t.id })).toMatchObject({ ok: false, field: "topicId" });
  });

  it("report: own scope only, without subject and citizen data", async () => {
    const range = { from: addDays(TODAY, -1), to: TODAY };
    const get = (userId: string, access: PetitionAccess) => org(() => getPetitionReport({ orgId, userId, access, ...range }));
    const all = (await get(u.boss, MANAGER))!, unit = (await get(u.chief, chief()))!;
    expect(all.totals.total).toBeGreaterThan(unit.totals.total);
    expect(unit.totals.total).toBeGreaterThan(0);
    expect(new Set(unit.items.map((i) => i.unit))).toEqual(new Set([`${T} A`, `${T} sub`].filter((n) => unit.items.some((i) => i.unit === n))));
    expect(all.groups.map((g) => g.rows.reduce((n, r) => n + r.total, 0))).toEqual([all.totals.total, all.totals.total, all.totals.total]);
    expect(JSON.stringify(all)).not.toMatch(/Нууц|99112233|Агуулга/);
    expect(await get(u.clerk, CLERK)).toBeNull();
  });
});
