/** MP-17 business trips against the real dev DB (RLS stage 3 via asOrg). Year 2032, injected `now`. */
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asOrg } from "@/db/org-routing";
import { loadAttendance } from "@/lib/attendance/load";
import { addDays } from "@/lib/attendance/dates";
import {
  canViewTrip, cancelTripCore, createTripCore, getTripCore, listTripsCore, reportTripCore, reviewTripCore, TRIP_ERRORS,
} from "@/lib/trips/core";
import type { TripScope } from "@/lib/trips/rules";
import { createTripSchema } from "@/lib/validators/trips";

const ownerUrl = process.env.DATABASE_URL!;
{
  const u = new URL(ownerUrl);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
}
const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });

const NOW = new Date("2032-03-01T12:00:00+08:00"); // a Monday
const LATER = new Date("2032-06-30T12:00:00+08:00");
const ALL: TripScope = { all: true, unitIds: new Set() };
const NONE: TripScope = { all: false, unitIds: new Set() };
let orgId = "", otherOrg = "", unitA = "", unitB = "";
const u: Record<"req" | "a" | "b" | "boss" | "stranger", string> = { req: "", a: "", b: "", boss: "", stranger: "" };
const files: string[] = [];

const create = (by: string, memberIds: string[], startDate: string, endDate = startDate) =>
  asOrg(orgId, () => createTripCore({ orgId, userId: by, now: NOW, data: createTripSchema.parse({ destination: "Дархан", purpose: "Шалгалт", startDate, endDate, transport: "car", memberIds, costAmount: "" }) }));
const must = async (p: ReturnType<typeof create>) => { const r = await p; if (!r.ok) throw new Error(r.error); return r.id; };
const review = (id: string, userId: string, scope: TripScope, decision: "approved" | "rejected" = "approved") =>
  asOrg(orgId, () => reviewTripCore({ orgId, userId, scope, id, decision, now: NOW }));
const statuses = async (uid: string, from: string, to = from) =>
  (await asOrg(orgId, () => loadAttendance(orgId, [uid], from, to, LATER))).get(uid)!.map((d) => d.status);

beforeAll(async () => {
  [{ id: orgId }] = await sql`select id from organizations where slug = 'taskflow-demo'` as unknown as [{ id: string }];
  [{ id: otherOrg }] = await sql`select id from organizations where id <> ${orgId} order by created_at limit 1` as unknown as [{ id: string }];
  const s = Date.now();
  for (const k of Object.keys(u) as (keyof typeof u)[]) {
    const [r] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
      values (${orgId}, ${"E2E·trip " + k}, 'Ажилтан', ${`e2e.trip.${s}.${k}@test.local`}, ${"E2E·trip " + k}, true) returning id`;
    u[k] = r.id;
  }
  const [type] = await sql`select unit_type_id from org_units where organization_id = ${orgId} limit 1`.catch(() => [undefined]);
  const mkUnit = async (n: string) => (type
    ? await sql`insert into org_units (organization_id, name, unit_type_id) values (${orgId}, ${"E2E·trip " + n}, ${type.unit_type_id}) returning id`
    : await sql`insert into org_units (organization_id, name) values (${orgId}, ${"E2E·trip " + n}) returning id`)[0].id as string;
  unitA = await mkUnit("A");
  unitB = await mkUnit("B");
  await sql`insert into user_org_units (user_id, org_unit_id, is_primary) values (${u.a}, ${unitA}, true), (${u.b}, ${unitB}, true)`;
});

afterAll(async () => {
  const ids = Object.values(u).filter(Boolean);
  if (ids.length) {
    await sql`delete from business_trips where requested_by in ${sql(ids)}`;
    if (files.length) await sql`delete from uploads where storage_key in ${sql(files)}`;
    await sql`delete from user_org_units where user_id in ${sql(ids)}`;
    await sql`delete from users where id in ${sql(ids)}`;
  }
  for (const id of [unitA, unitB].filter(Boolean)) await sql`delete from org_units where id = ${id}`;
  await sql.end();
});

describe("business trips (MP-17)", () => {
  it("an overlapping trip of any member is refused, a rejected one frees the days", async () => {
    const id = await must(create(u.req, [u.a, u.b], "2032-03-08", "2032-03-10"));
    const clash = await create(u.a, [u.a], "2032-03-10", "2032-03-12");
    expect(clash).toMatchObject({ ok: false, field: "memberIds" });
    expect(clash.ok ? "" : clash.error).toContain("E2E·trip a");
    expect((await create(u.a, [u.a], "2032-03-11")).ok).toBe(true);
    expect((await review(id, u.boss, ALL, "rejected")).ok).toBe(true);
    expect((await create(u.b, [u.b], "2032-03-09")).ok).toBe(true);
  });

  it("two simultaneous requests for the same person: exactly one wins", async () => {
    const r = await Promise.all([1, 2, 3, 4].map((i) => create(i % 2 ? u.a : u.b, i % 2 ? [u.a, u.b] : [u.b, u.a], "2032-03-15", "2032-03-16")));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
  });

  it("a member of another organization cannot be added", async () => {
    const [x] = await sql`select id from users where organization_id = ${otherOrg} and is_active limit 1`;
    expect(await create(u.req, [x.id], "2032-03-18")).toMatchObject({ ok: false, error: TRIP_ERRORS.badMember });
  });

  it("without the right nobody approves an own trip; a unit manager needs every member in scope", async () => {
    const id = await must(create(u.req, [u.a, u.b], "2032-03-22"));
    expect(await review(id, u.req, NONE)).toMatchObject({ ok: false, error: TRIP_ERRORS.notAllowed });
    expect(await review(id, u.a, { all: false, unitIds: new Set([unitA]) })).toMatchObject({ ok: false, error: TRIP_ERRORS.notAllowed });
    expect((await review(id, u.boss, { all: false, unitIds: new Set([unitA]) })).ok).toBe(false);
    expect((await review(id, u.stranger, NONE))).toMatchObject({ ok: false, error: TRIP_ERRORS.notFound });
    expect((await review(id, u.boss, { all: false, unitIds: new Set([unitA, unitB]) })).ok).toBe(true);
    expect((await review(id, u.boss, ALL)).ok).toBe(false); // already decided
  });

  it("approval makes work days trip days in attendance; cancelling restores them", async () => {
    // Fri 26 March – Mon 29 March
    const id = await must(create(u.a, [u.a], "2032-03-26", "2032-03-29"));
    const before = await statuses(u.a, "2032-03-26", "2032-03-29");
    expect(before).not.toContain("trip");
    await review(id, u.boss, ALL);
    const during = await statuses(u.a, "2032-03-26", "2032-03-29");
    expect(during.map((s, i) => (before[i] === "absent" ? s === "trip" : s === before[i]))).toEqual([true, true, true, true]);
    expect(during).toContain("trip");
    expect(await statuses(u.a, "2032-03-25")).not.toContain("trip");
    expect((await asOrg(orgId, () => cancelTripCore({ orgId, userId: u.a, scope: NONE, id, reason: "Хойшилсон", now: NOW }))).ok).toBe(true);
    expect(await statuses(u.a, "2032-03-26", "2032-03-29")).toEqual(before);
  });

  it("a holder of the right decides an own trip; a plain party sees who can", async () => {
    const id = await must(create(u.boss, [u.boss], "2032-04-12"));
    const [role] = await sql`insert into roles (organization_id, name) values (${orgId}, ${"E2E·trip role " + Date.now()}) returning id`;
    try {
      await sql`insert into role_permissions (role_id, permission_id) select ${role.id}, id from permissions where key = 'trip:manage'`;
      await sql`insert into user_roles (user_id, role_id) values (${u.boss}, ${role.id}), (${u.b}, ${role.id})`;
      const d = await asOrg(orgId, () => getTripCore({ orgId, userId: u.boss, scope: NONE, now: NOW }, id));
      expect(d!.actions.review).toBe(false);
      expect(d!.reviewers).toContain("E2E·trip b Ажилтан");
      const own = await asOrg(orgId, () => getTripCore({ orgId, userId: u.boss, scope: ALL, now: NOW }, id));
      expect(own).toMatchObject({ canReview: true, reviewers: null });
      expect((await review(id, u.boss, ALL)).ok).toBe(true);
    } finally {
      await sql`delete from user_roles where role_id = ${role.id}`;
      await sql`delete from roles where id = ${role.id}`;
    }
  });

  it("only parties and managers see a trip", async () => {
    const id = await must(create(u.req, [u.a], "2032-04-05"));
    const see = (userId: string, scope: TripScope, org = orgId) => asOrg(org, () => canViewTrip({ orgId: org, userId, scope }, id));
    expect(await see(u.req, NONE)).toBe(true);
    expect(await see(u.a, NONE)).toBe(true);
    expect(await see(u.boss, { all: false, unitIds: new Set([unitA]) })).toBe(true);
    expect(await see(u.boss, { all: false, unitIds: new Set([unitB]) })).toBe(false);
    expect(await see(u.stranger, NONE)).toBe(false);
    expect(await see(u.boss, ALL, otherOrg)).toBe(false);
    const list = (userId: string, view: "mine" | "scope", scope: TripScope) => asOrg(orgId, () => listTripsCore({ orgId, userId, view, scope, now: NOW }));
    expect((await list(u.a, "mine", NONE)).some((t) => t.id === id)).toBe(true);
    expect((await list(u.stranger, "mine", NONE))).toEqual([]);
    expect((await list(u.stranger, "scope", NONE))).toEqual([]);
    expect((await list(u.boss, "scope", { all: false, unitIds: new Set([unitA]) })).find((t) => t.id === id)?.canReview).toBe(true);
  });

  it("a report takes only the reporter's own fresh uploads and closes the trip", async () => {
    const id = await must(create(u.a, [u.a], "2032-03-02"));
    await review(id, u.boss, ALL);
    const mk = async (owner: string) => {
      const key = `trips/${orgId}/${crypto.randomUUID()}.pdf`;
      await sql`insert into uploads (organization_id, uploader_id, module, storage_key, mime_type, size_bytes) values (${orgId}, ${owner}, 'trips', ${key}, 'application/pdf', 10)`;
      files.push(key);
      return { fileUrl: `/uploads/${key}`, fileName: "тайлан.pdf" };
    };
    const report = (attachments: { fileUrl: string; fileName: string }[], now: Date) =>
      asOrg(orgId, () => reportTripCore({ orgId, userId: u.a, scope: NONE, id, report: "Болсон", attachments, now }));
    const mine = await mk(u.a);
    const day = new Date("2032-03-02T18:00:00+08:00");
    expect((await report([], NOW)).ok).toBe(false); // not finished yet
    expect(await report([await mk(u.b)], day)).toMatchObject({ ok: false, error: TRIP_ERRORS.badFile });
    expect((await report([mine], day)).ok).toBe(true);
    const d = await asOrg(orgId, () => getTripCore({ orgId, userId: u.a, scope: NONE, now: day }, id));
    expect(d).toMatchObject({ status: "reported", reportText: "Болсон" });
    expect(d!.attachments).toHaveLength(1);
    expect(await statuses(u.a, "2032-03-02")).toEqual(["trip"]);
    expect((await asOrg(orgId, () => cancelTripCore({ orgId, userId: u.boss, scope: ALL, id, reason: "x", now: day }))).ok).toBe(false);
  });

  it("back-dating stops at 30 days", async () => {
    expect(await create(u.req, [u.b], addDays("2032-03-01", -31))).toMatchObject({ ok: false, field: "startDate" });
  });
});
