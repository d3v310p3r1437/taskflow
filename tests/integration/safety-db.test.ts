/** MP-22 safety reports against the real dev DB (RLS stage 3 via asOrg). */
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asOrg } from "@/db/org-routing";
import * as core from "@/lib/safety/core";
import { HIDDEN_REPORTER } from "@/lib/safety/rules";
import type { SafetyAccess } from "@/lib/safety/scope";
import { addDays } from "@/lib/attendance/dates";
import { ubToday } from "@/lib/utils/tz";
import { createSafetyReportSchema } from "@/lib/validators/safety";

const ownerUrl = process.env.DATABASE_URL!;
{
  const u = new URL(ownerUrl);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
}
const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
const TODAY = ubToday(), SOON = addDays(TODAY, 7);
const T = "E2E·safety", E = core.SAFETY_ERRORS;
let orgId = "", otherOrg = "", unitA = "", unitB = "";
const u = { boss: "", chief: "", inv: "", rep: "", emp: "", out: "" };
const files: string[] = [];
const NONE: SafetyAccess = { manage: false, unitIds: new Set() };
const BOSS: SafetyAccess = { manage: true, unitIds: new Set() };
const CHIEF = (): SafetyAccess => ({ manage: false, unitIds: new Set([unitA]) });
const org = <R,>(f: () => Promise<R>) => asOrg(orgId, f);
const who = (k: keyof typeof u) => ({ orgId, userId: u[k], access: k === "boss" ? BOSS : k === "chief" ? CHIEF() : NONE });

const report = (o: Record<string, unknown> = {}, by: keyof typeof u = "rep") => org(() => core.createSafetyReport({
  orgId, userId: u[by], data: createSafetyReportSchema.parse({ kind: "accident", severity: "high", orgUnitId: unitA, location: `${T} цех`, occurredOn: TODAY, description: "Тайлбар", ...o }),
}));
const create = async (o?: Record<string, unknown>) => { const r = await report(o); if (!r.ok) throw new Error(r.error); return r.id; };
const open = (k: keyof typeof u, id: string, inOrg = orgId) => org(() => core.getSafetyReport({ ...who(k), orgId: inOrg }, id));
const assess = (id: string, o: Record<string, unknown> = {}) =>
  org(() => core.assessSafetyReport({ ...who("boss"), id, kind: "accident", severity: "high", orgUnitId: unitA, investigatorId: u.inv, ...o }));
const act = async (id: string, assigneeId = u.emp) => {
  const r = await org(() => core.addSafetyAction({ ...who("boss"), id, title: "Хаалт тавих", assigneeId, dueDate: SOON }));
  if (!r.ok) throw new Error(r.error);
  return r.report.action!.id;
};
const finish = (k: keyof typeof u, actionId: string, photos: { fileUrl: string; fileName: string }[] = []) => org(() => core.finishSafetyAction({ ...who(k), actionId, note: "Хийлээ", photos }));
const photo = async (owner: string, ext = "jpg") => {
  const key = `safety/${orgId}/${crypto.randomUUID()}.${ext}`;
  files.push(key);
  await sql`insert into uploads (organization_id, uploader_id, module, storage_key, mime_type, size_bytes) values (${orgId}, ${owner}, 'safety', ${key}, 'image/jpeg', 10)`;
  return { fileUrl: `/uploads/${key}`, fileName: "a.jpg" };
};

beforeAll(async () => {
  [{ id: orgId }] = await sql`select id from organizations where slug = 'taskflow-demo'` as unknown as [{ id: string }];
  [{ id: otherOrg }] = await sql`select id from organizations where id <> ${orgId} order by created_at limit 1` as unknown as [{ id: string }];
  const s = Date.now();
  for (const k of Object.keys(u) as (keyof typeof u)[]) {
    [{ id: u[k] }] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
      values (${orgId}, ${`${T} ${k}`}, 'Нэр', ${`e2e.safety.${s}.${k}@test.local`}, ${`${T} ${k}`}, true) returning id` as unknown as [{ id: string }];
  }
  const unit = async (n: string) => (await sql`insert into org_units (organization_id, name) values (${orgId}, ${`${T} ${n}`}) returning id`)[0].id as string;
  unitA = await unit("A"); unitB = await unit("B");
});

afterAll(async () => {
  const ids = Object.values(u).filter(Boolean);
  await sql`delete from hse_reports where organization_id = ${orgId} and location like ${T + "%"}`;
  if (files.length) await sql`delete from uploads where storage_key in ${sql(files)}`;
  if (ids.length) await sql`delete from users where id in ${sql(ids)}`;
  for (const id of [unitA, unitB].filter(Boolean)) await sql`delete from org_units where id = ${id}`;
  await sql.end();
});

describe("safety reports (MP-22)", () => {
  it("numbers stay unique and gapless when reported at the same moment; dates are checked", async () => {
    const out = await Promise.all(Array.from({ length: 8 }, () => report()));
    const nos = out.map((r) => (r.ok ? Number(r.number.split("-")[2]) : NaN)).sort((a, b) => a - b);
    expect(new Set(nos).size).toBe(8);
    expect(nos[7] - nos[0]).toBe(7);
    expect(await report({ occurredOn: addDays(TODAY, 1) })).toMatchObject({ ok: false, field: "occurredOn", error: E.future });
    expect(createSafetyReportSchema.shape.occurredTime.safeParse("25:00").success).toBe(false);
    const at = new Date(`${TODAY}T02:00:00Z`); // 10:00 in Ulaanbaatar
    const timed = (occurredTime: string) => org(() => core.createSafetyReport({ orgId, userId: u.rep, now: at, data: createSafetyReportSchema.parse({ kind: "accident", severity: "low", location: `${T} цаг`, occurredOn: TODAY, occurredTime, description: "x" }) }));
    expect(await timed("10:01")).toMatchObject({ ok: false, field: "occurredOn" });
    const ok = await timed("09:30");
    expect((await open("boss", ok.ok ? ok.id : ""))!).toMatchObject({ occurredTime: "09:30", actDue: `${addDays(TODAY, 2)} 09:30` });
    expect((await open("rep", ok.ok ? ok.id : ""))!.actDue).toBeNull();
    expect(await report({ orgUnitId: crypto.randomUUID() })).toMatchObject({ ok: false, field: "orgUnitId" });
  });

  it("a hidden reporter's name reaches nobody but themselves, in no field", async () => {
    const id = await create({ hideReporter: true });
    await assess(id);
    for (const k of ["boss", "chief", "inv"] as const) {
      const r = (await open(k, id))!;
      expect(r.reporter, k).toBe(HIDDEN_REPORTER);
      expect(JSON.stringify(r), k).not.toContain(`${T} rep`);
      expect(JSON.stringify(r), k).not.toContain(u.rep);
    }
    expect((await open("rep", id))!.reporter).toContain(`${T} rep`);
    expect(await sql`select 1 from hse_events where report_id = ${id} and actor_id = ${u.rep}`).toHaveLength(0);
    expect((await open("boss", await create()))!.reporter).toContain(`${T} rep`);
  });

  it("injuries: manager and investigator only; the unit manager and the reporter do not see them", async () => {
    const id = await create();
    await assess(id);
    const add = (k: keyof typeof u, injured = { personName: "Зочин", degree: "severe" as const, description: "Гар-гэмтэл", lostDays: 3 }) => org(() => core.addInjury({ ...who(k), id, injured }));
    expect(await add("inv")).toMatchObject({ ok: true });
    expect(await add("chief")).toMatchObject({ ok: false, error: E.notAllowed });
    expect(await add("rep")).toMatchObject({ ok: false, error: E.notAllowed });
    for (const k of ["boss", "inv"] as const) expect((await open(k, id))!.injuries, k).toMatchObject([{ person: "Зочин", degree: "severe", lostDays: 3 }]);
    for (const k of ["chief", "rep"] as const) {
      const r = (await open(k, id))!;
      expect(r.injuries, k).toBeNull();
      expect(JSON.stringify(r), k).not.toMatch(/Гар-гэмтэл|Зочин/);
    }
    expect(await assess(id, { kind: "near_miss" })).toMatchObject({ ok: false, field: "kind" });
    expect(await assess(id, { kind: "poisoning" })).toMatchObject({ ok: true });
    const injuryId = (await open("boss", id))!.injuries![0].id;
    expect(await org(() => core.removeInjury({ ...who("boss"), id, injuryId }))).toMatchObject({ ok: true });
    expect(await assess(id, { kind: "near_miss" })).toMatchObject({ ok: true });
  });

  it("strangers, other units and other organizations see nothing; the reporter sees no findings, history or others' actions", async () => {
    const id = await create();
    await assess(id);
    await org(() => core.saveSafetyFindings({ ...who("inv"), id, findings: "Дүгнэлт-нууц" }));
    const a = await act(id);
    expect(await open("out", id)).toBeNull();
    expect(await open("boss", id, otherOrg)).toBeNull();
    expect(await open("chief", await create({ orgUnitId: unitB }))).toBeNull();
    const seen = (await open("rep", id))!;
    expect(seen).toMatchObject({ full: false, findings: null, investigator: null, actions: [], events: [] });
    expect((await open("emp", id))!).toMatchObject({ full: false, reporter: null, findings: null, actions: [{ id: a, rights: { finish: true, verify: false } }] });
    const rows = await org(() => core.listSafetyReports({ ...who("chief"), view: "open" }));
    expect(rows.map((r) => r.id)).toContain(id);
    expect(new Set(rows.map((r) => r.unit))).toEqual(new Set([`${T} A`]));
    expect(await org(() => core.listSafetyReports({ ...who("out"), view: "open" }))).toEqual([]);
  });

  it("nobody verifies their own work; an unfinished action blocks closing; the history keeps every step", async () => {
    const id = await create();
    expect(await org(() => core.closeSafetyReport({ ...who("boss"), id }))).toMatchObject({ ok: false, error: E.findingsRequired });
    await assess(id);
    await org(() => core.saveSafetyFindings({ ...who("inv"), id, findings: "Хаалтгүй байсан" }));
    const a = await act(id), own = await act(id, u.boss);
    const close = () => org(() => core.closeSafetyReport({ ...who("boss"), id }));
    const verify = (k: keyof typeof u, actionId: string) => org(() => core.verifySafetyAction({ ...who(k), actionId }));
    expect(await close()).toMatchObject({ ok: false, error: E.openActions });
    expect(await finish("boss", a)).toMatchObject({ ok: false, error: E.notAllowed }); // only the assignee
    expect(await finish("out", a)).toMatchObject({ ok: false, error: E.notFound });
    await finish("emp", a);
    expect(await finish("emp", a)).toMatchObject({ ok: false }); // double click
    expect(await close()).toMatchObject({ ok: false, error: E.openActions }); // done, not verified yet
    expect(await org(() => core.returnSafetyAction({ ...who("inv"), actionId: a, reason: "Бэхлээгүй" }))).toMatchObject({ ok: true });
    await finish("emp", a);
    expect(await verify("emp", a)).toMatchObject({ ok: false });
    expect(await verify("inv", a)).toMatchObject({ ok: true });
    await finish("boss", own);
    expect(await verify("boss", own)).toMatchObject({ ok: false, error: E.notAllowed });
    await expect(sql`update hse_actions set status = 'verified', verified_by = assignee_id, verified_at = now() where id = ${own}`).rejects.toThrow(/hse_actions_verified_check/);
    expect(await verify("chief", own)).toMatchObject({ ok: true });
    expect(await close()).toMatchObject({ ok: true });
    const r = (await open("boss", id))!;
    expect(r.status).toBe("closed");
    expect(Object.values(r.rights).some(Boolean)).toBe(false);
    expect(r.events.map((e) => e.type)).toEqual(["closed", "action_verified", "action_done", "action_verified", "action_done", "action_returned", "action_done", "action_added", "action_added", "findings", "assessed", "reported"]);
  });

  it("closing and adding an action at the same moment never leaves an open action on a closed report", async () => {
    const id = await create();
    await org(() => core.saveSafetyFindings({ ...who("boss"), id, findings: "x" }));
    await Promise.all([
      org(() => core.closeSafetyReport({ ...who("boss"), id })),
      org(() => core.addSafetyAction({ ...who("boss"), id, title: "Зэрэг", assigneeId: u.emp, dueDate: SOON })),
    ]);
    const [x] = await sql`select r.status, (select count(*)::int from hse_actions where report_id = r.id) as n from hse_reports r where id = ${id}`;
    expect([["closed", 0], ["action_required", 1]]).toContainEqual([x.status, x.n]);
  });

  it("reassigning, cancelling and rejecting", async () => {
    const id = await create();
    const a = await act(id);
    const change = (o: Record<string, unknown>) => org(() => core.changeSafetyAction({ ...who("boss"), actionId: a, title: "Хаалт", assigneeId: u.out, dueDate: SOON, ...o }));
    expect(await change({ dueDate: addDays(TODAY, -1) })).toMatchObject({ ok: false, field: "dueDate" });
    expect(await change({})).toMatchObject({ ok: true, report: { action: { assigneeId: u.out, previousAssigneeId: u.emp } } });
    expect(await open("emp", id)).toBeNull(); // handed on
    expect((await org(() => core.listMySafetyTasks({ orgId, userId: u.out }))).map((t) => t.id)).toEqual([a]);
    expect(await org(() => core.rejectSafetyReport({ ...who("boss"), id, reason: "x" }))).toMatchObject({ ok: false });
    expect(await org(() => core.cancelSafetyAction({ ...who("boss"), actionId: a, reason: "Давхардсан" }))).toMatchObject({ ok: true });
    const accident = await create();
    expect(await org(() => core.rejectSafetyReport({ ...who("boss"), id: accident, reason: "x" }))).toMatchObject({ ok: false, error: E.notAllowed });
    const other = await create({ kind: "near_miss" });
    expect(await org(() => core.rejectSafetyReport({ ...who("rep"), id: other, reason: "x" }))).toMatchObject({ ok: false, error: E.notAllowed });
    expect(await org(() => core.rejectSafetyReport({ ...who("chief"), id: other, reason: "Үндэслэлгүй" }))).toMatchObject({ ok: true });
    expect((await open("rep", other))!).toMatchObject({ status: "rejected", rejectReason: "Үндэслэлгүй" });
  });

  it("photos: only one's own fresh picture; an action's photo stays hidden from the reporter", async () => {
    const count = async () => (await sql`select count(*)::int as n from hse_reports where organization_id = ${orgId}`)[0].n;
    const before = await count();
    expect(await report({ photos: [await photo(u.out)] })).toMatchObject({ ok: false, error: E.badFile });
    expect(await report({ photos: [await photo(u.rep, "pdf")] })).toMatchObject({ ok: false, error: E.badFile });
    expect(await count()).toBe(before);
    const id = await create({ photos: [await photo(u.rep)] });
    const a = await act(id);
    await finish("emp", a, [await photo(u.emp)]);
    const full = (await open("boss", id))!;
    const get = (k: keyof typeof u, p: string) => org(() => core.getSafetyPhoto(who(k), p));
    const [first, second] = [full.photos[0], full.actions[0].photos[0]];
    expect([!!(await get("rep", first)), !!(await get("emp", first)), !!(await get("out", first))]).toEqual([true, true, false]);
    expect([!!(await get("emp", second)), !!(await get("chief", second)), !!(await get("rep", second))]).toEqual([true, true, false]);
  });

  it("summary: own scope only, without reporters, descriptions and health data", async () => {
    const get = (k: keyof typeof u) => org(() => core.getSafetySummary({ ...who(k), from: addDays(TODAY, -1), to: TODAY }));
    const all = (await get("boss"))!, unit = (await get("chief"))!;
    expect(all.totals.total).toBeGreaterThan(unit.totals.total);
    expect(unit.totals.total).toBeGreaterThan(0);
    expect(all.daysSinceAccident).toBe(0);
    expect(all.groups.map((g) => g.rows.reduce((n, r) => n + r.total, 0))).toEqual(Array(3).fill(all.totals.total));
    expect(JSON.stringify(all)).not.toMatch(/Тайлбар|Гар-гэмтэл|Дүгнэлт-нууц/);
    expect(JSON.stringify(all)).not.toContain(`${T} rep`);
    expect(await get("rep")).toBeNull();
  });
});
