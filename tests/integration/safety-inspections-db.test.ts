/** MP-22 part B: check sheets and inspections against the real dev DB (RLS stage 3 via asOrg). */
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asOrg } from "@/db/org-routing";
import * as safety from "@/lib/safety/core";
import * as core from "@/lib/safety/inspections";
import type { SafetyAccess } from "@/lib/safety/scope";
import { addDays } from "@/lib/attendance/dates";
import { ubToday } from "@/lib/utils/tz";
import { checklistSchema } from "@/lib/validators/safety-inspections";

const ownerUrl = process.env.DATABASE_URL!;
{
  const u = new URL(ownerUrl);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
}
const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
const TODAY = ubToday(), SOON = addDays(TODAY, 7);
const T = "E2E·inspect", E = core.INSPECTION_ERRORS;
let orgId = "", otherOrg = "", unitA = "", unitB = "", sheet = "";
const u = { boss: "", chief: "", insp: "", insp2: "", emp: "" };
const access = (k: keyof typeof u): SafetyAccess => ({ manage: k === "boss", inspect: k === "boss" || k.startsWith("insp"), unitIds: new Set(k === "chief" ? [unitA] : []) });
const org = <R,>(f: () => Promise<R>) => asOrg(orgId, f);
const who = (k: keyof typeof u) => ({ orgId, userId: u[k], access: access(k) });
const save = (k: keyof typeof u, questions: string[], id?: string) =>
  org(() => core.saveChecklist({ ...who(k), data: checklistSchema.parse({ id, title: `${T} хуудас`, sections: [{ title: "Гал", questions }] }) }));
const start = (k: keyof typeof u, o: Record<string, unknown> = {}) =>
  org(() => core.startInspection({ ...who(k), data: { checklistId: sheet, orgUnitId: unitA, location: `${T} цех`, inspectedOn: TODAY, ...o } }));
const begin = async (k: keyof typeof u = "insp") => { const r = await start(k); if (!r.ok) throw new Error(r.error); return r.id; };
const see = (k: keyof typeof u, id: string, o = orgId) => org(() => core.getInspection({ ...who(k), orgId: o }, id));
const fill = async (k: keyof typeof u, id: string, answers: ("yes" | "no" | "na" | null)[], note: string | null = "Хаалтгүй") => {
  const d = (await see("boss", id))!;
  return d.answers.map((a, i) => ({ id: a.id, answer: answers[i] ?? null, note: answers[i] === "no" ? note : null }));
};
const finish = async (id: string, answers: ("yes" | "no" | "na" | null)[], k: keyof typeof u = "insp", note?: string | null) => {
  const input = await fill(k, id, answers, note);
  return org(() => core.finishInspection({ ...who(k), id, answers: input }));
};
const act = (k: keyof typeof u, answerId: string, o: Record<string, unknown> = {}) =>
  org(() => core.addInspectionAction({ ...who(k), answerId, title: `${T} хаалт`, assigneeId: u.emp, dueDate: SOON, ...o }));

beforeAll(async () => {
  [{ id: orgId }] = await sql`select id from organizations where slug = 'taskflow-demo'` as unknown as [{ id: string }];
  [{ id: otherOrg }] = await sql`select id from organizations where id <> ${orgId} order by created_at limit 1` as unknown as [{ id: string }];
  const s = Date.now();
  for (const k of Object.keys(u) as (keyof typeof u)[]) {
    [{ id: u[k] }] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
      values (${orgId}, ${`${T} ${k}`}, 'Нэр', ${`e2e.inspect.${s}.${k}@test.local`}, ${`${T} ${k}`}, true) returning id` as unknown as [{ id: string }];
  }
  const unit = async (n: string) => (await sql`insert into org_units (organization_id, name) values (${orgId}, ${`${T} ${n}`}) returning id`)[0].id as string;
  unitA = await unit("A"); unitB = await unit("B");
  const r = await save("boss", ["А1?", "А2?", "А3?"]);
  if (!r.ok) throw new Error(r.error);
  sheet = r.id;
});

afterAll(async () => {
  const ids = Object.values(u).filter(Boolean);
  await sql`delete from hse_inspections where organization_id = ${orgId} and location like ${T + "%"}`;
  await sql`delete from hse_checklists where organization_id = ${orgId} and title like ${T + "%"}`;
  await sql`delete from hse_reports where organization_id = ${orgId} and location like ${T + "%"}`;
  if (ids.length) await sql`delete from users where id in ${sql(ids)}`;
  for (const id of [unitA, unitB].filter(Boolean)) await sql`delete from org_units where id = ${id}`;
  await sql.end();
});

describe("inspections (MP-22 B)", () => {
  it("only hse:manage writes check sheets; who may start where", async () => {
    expect(await save("insp", ["x?"])).toMatchObject({ ok: false, error: E.notAllowed });
    expect(await save("chief", ["x?"], sheet)).toMatchObject({ ok: false });
    expect(await start("emp")).toMatchObject({ ok: false, error: E.notAllowed });
    expect(await start("chief", { orgUnitId: unitB })).toMatchObject({ ok: false, error: E.outOfScope });
    expect(await start("chief", { orgUnitId: undefined })).toMatchObject({ ok: false, error: E.outOfScope });
    expect(await start("insp", { inspectedOn: addDays(TODAY, 1) })).toMatchObject({ ok: false, error: E.future });
    expect(await start("insp", { checklistId: crypto.randomUUID() })).toMatchObject({ ok: false, error: E.sheetNotFound });
    expect((await start("chief")).ok).toBe(true);
  });

  it("editing or retiring the sheet never changes an inspection already started", async () => {
    const id = await begin();
    expect((await save("boss", ["Шинэ?"], sheet)).ok).toBe(true);
    expect((await see("insp", id))!.answers.map((a) => a.question)).toEqual(["А1?", "А2?", "А3?"]);
    await org(() => core.setChecklistActive({ ...who("boss"), id: sheet, isActive: false }));
    expect(await start("insp")).toMatchObject({ ok: false, error: E.sheetNotFound });
    expect((await finish(id, ["yes", "yes", "na"])).ok).toBe(true);
    await org(() => core.setChecklistActive({ ...who("boss"), id: sheet, isActive: true }));
    await save("boss", ["А1?", "А2?", "А3?"], sheet);
  });

  it("a draft is private, saved in part, and only its inspector writes to it", async () => {
    const id = await begin(), other = await begin("insp2");
    expect([await see("chief", id), await see("insp2", id), await see("emp", id)]).toEqual([null, null, null]);
    const mine = await fill("insp", id, ["yes"]), foreign = await fill("insp2", other, ["no"]);
    // Answers of another inspection sent along are ignored
    expect(await org(() => core.saveAnswers({ ...who("insp"), id, answers: [...mine, ...foreign] }))).toEqual({ ok: true });
    expect((await see("insp", id))!.answers.map((a) => a.answer)).toEqual(["yes", null, null]);
    expect((await see("insp2", other))!.answers.map((a) => a.answer)).toEqual([null, null, null]);
    expect(await org(() => core.saveAnswers({ ...who("insp2"), id, answers: mine }))).toMatchObject({ ok: false, error: E.notFound });
    expect(await org(() => core.saveAnswers({ ...who("boss"), id, answers: mine }))).toMatchObject({ ok: false, error: E.notAllowed });
    expect(await org(() => core.countMyDraftInspections(who("insp")))).toBe(1);
    expect(await org(() => core.discardInspection({ ...who("insp"), id }))).toMatchObject({ ok: true });
    expect(await see("insp", id)).toBeNull();
  });

  it("finishing needs every answer and a note for each «Үгүй», keeps what was typed, and is final", async () => {
    const id = await begin();
    const bad = await finish(id, ["yes", "no", null], "insp", null);
    expect(bad).toMatchObject({ ok: false, error: E.incomplete });
    expect(Object.keys((bad as { problems: object }).problems)).toHaveLength(2);
    expect((await see("insp", id))!.answers.map((a) => a.answer)).toEqual(["yes", "no", null]);
    expect(await finish(id, ["yes", "no", "na"])).toMatchObject({ ok: true, score: { yes: 1, no: 1, na: 1, percent: 50 } });
    expect(await finish(id, ["yes", "yes", "yes"])).toMatchObject({ ok: false, error: E.notAllowed });
    expect(await org(() => core.discardInspection({ ...who("boss"), id }))).toMatchObject({ ok: false, error: E.notAllowed });
    expect((await see("chief", id))!.status).toBe("finished");
    expect(await see("insp2", id)).toBeNull();
    expect(await see("boss", id, otherOrg)).toBeNull();
  });

  it("each «Үгүй» gives one action; all of them hang on one report that part A carries on", async () => {
    const id = await begin();
    const d0 = (await see("insp", id))!;
    expect(await act("insp", d0.answers[0].id)).toMatchObject({ ok: false, error: E.notAllowed }); // still a draft
    await finish(id, ["no", "no", "yes"]);
    const [a, b, c] = d0.answers.map((x) => x.id);
    expect(await act("insp", c)).toMatchObject({ ok: false, error: E.notProblem });
    expect(await act("insp2", a)).toMatchObject({ ok: false, error: E.notFound });
    expect(await act("insp", a, { dueDate: addDays(TODAY, -1) })).toMatchObject({ ok: false, field: "dueDate" });
    expect((await see("insp", id))!.report).toBeNull(); // the refused action left no report behind
    // Two people at the same moment: one action, one report
    const both = await Promise.all([act("insp", a), act("chief", a)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ error: E.hasAction });
    expect((await act("chief", b)).ok).toBe(true);
    const d = (await see("insp", id))!;
    expect(d.answers.map((x) => x.action?.status)).toEqual(["open", "open", undefined]);
    const r = (await org(() => safety.getSafetyReport(who("insp"), d.report!.id)))!;
    expect([r.kind, r.status, r.actions.length, r.investigatorId]).toEqual(["unsafe_condition", "action_required", 2, u.insp]);
    // The assignee sees the task and finishes it; the inspector verifies; then the report closes and takes no more actions
    expect((await org(() => safety.listMySafetyTasks(who("emp")))).filter((t) => t.reportId === r.id)).toHaveLength(2);
    for (const x of r.actions) {
      expect((await org(() => safety.finishSafetyAction({ ...who("emp"), actionId: x.id, note: "Хийсэн", photos: [] }))).ok).toBe(true);
      expect((await org(() => safety.verifySafetyAction({ ...who("insp"), actionId: x.id }))).ok).toBe(true);
    }
    await org(() => safety.saveSafetyFindings({ ...who("insp"), id: r.id, findings: "Хаалт хийсэн" }));
    expect((await org(() => safety.closeSafetyReport({ ...who("boss"), id: r.id }))).ok).toBe(true);
    expect((await see("insp", id))!.rights.addAction).toBe(false);
  });

  it("lists and the summary keep to what each person may see", async () => {
    const mine = (k: keyof typeof u) => org(() => core.listInspections(who(k))).then((rows) => rows.filter((r) => r.location.startsWith(T)));
    const [boss, chief, insp, emp] = await Promise.all((["boss", "chief", "insp", "emp"] as const).map(mine));
    expect(emp).toEqual([]);
    expect(chief.every((r) => r.status === "finished" || r.inspector.includes("chief"))).toBe(true);
    expect(insp.every((r) => r.inspector.includes("insp"))).toBe(true);
    expect(boss.length).toBeGreaterThan(insp.length);
    const s = await org(() => core.getInspectionSummary({ ...who("chief"), from: TODAY, to: TODAY }));
    expect(s.total).toBe(s.rows.length);
    expect(s.groups[0].rows.map((g) => g.label)).toEqual([`${T} A`]);
    expect((await org(() => core.getInspectionSummary({ ...who("boss"), from: "2001-01-01", to: "2001-12-31" }))).score.percent).toBeNull();
  });
});
