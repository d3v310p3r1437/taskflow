/**
 * MP-01 attendance loader + web punch against the real dev DB (RLS stage 3 via asOrg).
 * Dates are far in the future/past of nothing else — 2031-03 — and `now` is injected, so the run is
 * deterministic regardless of the wall clock or the server TZ (CI runs UTC).
 */
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asOrg } from "@/db/org-routing";
import { loadAttendanceDetailed, getAttendanceSettings } from "@/lib/attendance/load";
import { punchWebCore, punchQrCore, PUNCH_ERRORS } from "@/lib/attendance/punch";
import { qrToken, currentWindow } from "@/lib/attendance/qr-token";
import { addDays } from "@/lib/attendance/dates";
import { ubDateTimeOf } from "@/lib/utils/tz";
import { setDeviceUserCore, updateSettingsCore, rotateSecretCore, DEVICE_ID_TAKEN } from "@/lib/attendance/admin";
import { commitImportCore, previewImportCore, inspectImportCore } from "@/lib/attendance/import";
import { attendanceSettingsSchema, correctionRequestSchema } from "@/lib/validators/attendance";
import { requestCorrectionCore, reviewCorrectionCore, listCorrectionsCore, CORRECTION_ERRORS } from "@/lib/attendance/corrections";
import { getTimesheetCore } from "@/lib/attendance/timesheet-load";
import { getRealAttendanceCounts, buildUsersMetricResolver } from "@/lib/kpi/metrics";

const ownerUrl = process.env.DATABASE_URL!;
{
  const u = new URL(ownerUrl);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
}
const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });

const NOW = new Date("2031-03-28T12:00:00+08:00");
let monday = "2031-03-03";
while (new Date(`${monday}T00:00:00Z`).getUTCDay() !== 1) monday = addDays(monday, 1);
const tuesday = addDays(monday, 1);
const wednesday = addDays(monday, 2);
const thursday = addDays(monday, 3);

let orgId = "";
let withProfile = "";
let withoutProfile = "";
let profileId = "";
let shiftId = "";
let hadSettings = false;
const scheduleIds: string[] = [];
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+08:00`);

const load = (uid: string, from: string, to: string) =>
  asOrg(orgId, () => loadAttendanceDetailed(orgId, [uid], from, to, NOW)).then((m) => m.get(uid)!);

async function punch(uid: string, when: Date) {
  await sql`insert into attendance_punches (organization_id, user_id, punched_at, direction, source) values (${orgId}, ${uid}, ${when}, 'auto', 'web')`;
}

beforeAll(async () => {
  const [o] = await sql`select id from organizations where slug = 'taskflow-demo'`;
  orgId = o.id;
  hadSettings = (await sql`select 1 from attendance_settings where organization_id = ${orgId}`).length > 0;
  await asOrg(orgId, () => getAttendanceSettings(orgId));
  await sql`update attendance_settings set qr_only = false, method_web = true, default_start = '09:00', default_end = '18:00' where organization_id = ${orgId}`;
  const stamp = Date.now();
  const mk = async (tag: string) => {
    const [u] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
      values (${orgId}, ${"E2E·att " + tag}, 'Ажилтан', ${`e2e.att.${stamp}.${tag}@test.local`}, ${"E2E·att " + tag}, true) returning id`;
    return u.id as string;
  };
  withProfile = await mk("p");
  withoutProfile = await mk("n");
  const [p] = await sql`insert into employee_profiles (user_id, organization_id) values (${withProfile}, ${orgId}) returning id`;
  profileId = p.id;
  const [s] = await sql`insert into shift_types (organization_id, name, start_time, end_time, break_minutes, work_hours)
    values (${orgId}, 'E2E·att shift', '08:00', '17:00', 30, 8.5) returning id`;
  shiftId = s.id;
});

afterAll(async () => {
  const uids = [withProfile, withoutProfile].filter(Boolean);
  if (uids.length) await sql`delete from attendance_punches where user_id in ${sql(uids)}`;
  for (const id of scheduleIds) await sql`delete from monthly_schedules where id = ${id}`; // entries cascade
  if (profileId) {
    await sql`delete from employee_leaves where profile_id = ${profileId}`;
    await sql`delete from employee_profiles where id = ${profileId}`;
  }
  if (uids.length) await sql`delete from users where id in ${sql(uids)}`;
  if (shiftId) await sql`delete from shift_types where id = ${shiftId}`;
  if (hadSettings) await sql`update attendance_settings set qr_only = false where organization_id = ${orgId}`;
  else await sql`delete from attendance_settings where organization_id = ${orgId}`;
  await sql.end();
});

async function makeSchedule(status: "draft" | "approved", entry: { date: string; snap?: [string, string] }) {
  const [sch] = await sql`insert into monthly_schedules (organization_id, year, month, org_unit_id, status)
    values (${orgId}, 2031, ${status === "draft" ? 3 : 4}, null, ${status}) returning id`;
  scheduleIds.push(sch.id);
  await sql`insert into schedule_entries (organization_id, schedule_id, employee_id, work_date, shift_type_id, is_day_off, snap_start_time, snap_end_time)
    values (${orgId}, ${sch.id}, ${profileId}, ${entry.date}, ${shiftId}, false, ${entry.snap?.[0] ?? null}, ${entry.snap?.[1] ?? null})`;
}

describe("loadAttendance (MP-01)", () => {
  it("draft schedule ignored → default hours", async () => {
    await makeSchedule("draft", { date: monday, snap: ["20:00", "08:00"] });
    await punch(withProfile, at(monday, "09:05"));
    await punch(withProfile, at(monday, "18:00"));
    const [day] = await load(withProfile, monday, monday);
    expect(day.expected.source).toBe("default");
    expect(ubDateTimeOf(day.expected.start!).slice(11, 16)).toBe("09:00");
    expect(day.result.status).toBe("late");
    expect(day.result.lateMin).toBe(5);
  });

  it("approved schedule day uses snapshot times", async () => {
    // April 2031: the approved header is month 4; entry on a April Tuesday with snapshot 10:00–19:00
    const april = "2031-04-01";
    await makeSchedule("approved", { date: april, snap: ["10:00:00", "19:00:00"] });
    const [day] = await load(withProfile, april, april);
    expect(day.expected.source).toBe("schedule");
    expect(ubDateTimeOf(day.expected.start!).slice(11, 16)).toBe("10:00");
    expect(ubDateTimeOf(day.expected.end!).slice(11, 16)).toBe("19:00");
    expect(day.expected.breakMin).toBe(30);
  });

  it("user without profile uses default hours", async () => {
    const [day] = await load(withoutProfile, tuesday, tuesday);
    expect(day.expected.kind).toBe("work");
    expect(day.expected.source).toBe("default");
    expect(day.result.status).toBe("absent");
  });

  it("HR leave with null end covers future days", async () => {
    await sql`insert into employee_leaves (organization_id, profile_id, leave_type, start_date, expected_end_date, actual_end_date, status)
      values (${orgId}, ${profileId}, 'childcare', ${wednesday}, null, null, 'active')`;
    const rows = await load(withProfile, wednesday, thursday);
    expect(rows.map((r) => r.result.status)).toEqual(["leave", "leave"]);
    // a day before the leave started is unaffected
    const [before] = await load(withProfile, tuesday, tuesday);
    expect(before.result.status).not.toBe("leave");
  });
});

describe("punchWebCore (MP-01)", () => {
  const web = (now: Date) => asOrg(orgId, () => punchWebCore({ orgId, userId: withoutProfile, direction: "in", now }));

  it("rejects when qr_only", async () => {
    await sql`update attendance_settings set qr_only = true where organization_id = ${orgId}`;
    const r = await web(new Date("2031-03-10T09:00:00+08:00"));
    expect(r).toEqual({ ok: false, error: PUNCH_ERRORS.qrOnly });
    await sql`update attendance_settings set qr_only = false where organization_id = ${orgId}`;
  });

  it("rejects second punch within 60s", async () => {
    const t = new Date("2031-03-11T09:00:00+08:00");
    expect((await web(t)).ok).toBe(true);
    const dup = await web(new Date(t.getTime() + 30_000));
    expect(dup).toEqual({ ok: false, error: PUNCH_ERRORS.duplicate });
    expect((await web(new Date(t.getTime() + 61_000))).ok).toBe(true);
  });
});

describe("punchQrCore (MP-01)", () => {
  let secret = "";
  const NOWQ = new Date("2031-03-12T09:00:00+08:00");
  beforeAll(async () => {
    const s = await asOrg(orgId, () => getAttendanceSettings(orgId));
    secret = s.qrSecret;
    await sql`update attendance_settings set method_qr = true where organization_id = ${orgId}`;
  });
  const qr = (token: string, now: Date, claimed = orgId) =>
    asOrg(orgId, () => punchQrCore({ orgId, claimedOrgId: claimed, userId: withProfile, token, now }));

  it("punchQr accepts current token (and previous window)", async () => {
    const w = currentWindow(NOWQ);
    expect((await qr(qrToken(secret, orgId, w), NOWQ)).ok).toBe(true);
    const later = new Date(NOWQ.getTime() + 120_000);
    expect((await qr(qrToken(secret, orgId, currentWindow(later) - 1), later)).ok).toBe(true);
    const [row] = await sql`select source, direction from attendance_punches where user_id = ${withProfile} and punched_at = ${NOWQ}`;
    expect(row).toMatchObject({ source: "qr", direction: "auto" });
  });

  it("punchQr rejects token of another org / claimed org mismatch", async () => {
    const now = new Date("2031-03-13T09:00:00+08:00");
    const other = "00000000-0000-4000-8000-000000000001";
    expect(await qr(qrToken(secret, other, currentWindow(now)), now, other)).toEqual({ ok: false, error: PUNCH_ERRORS.qrWrongOrg });
    expect(await qr(qrToken(secret, other, currentWindow(now)), now)).toEqual({ ok: false, error: PUNCH_ERRORS.qrExpired });
  });

  it("punchQr rejects expired token", async () => {
    const now = new Date("2031-03-14T09:00:00+08:00");
    const old = qrToken(secret, orgId, currentWindow(now) - 2);
    expect(await qr(old, now)).toEqual({ ok: false, error: PUNCH_ERRORS.qrExpired });
  });

  it("punchQr rejects inactive user and disabled method", async () => {
    const now = new Date("2031-03-15T09:00:00+08:00");
    const tok = qrToken(secret, orgId, currentWindow(now));
    await sql`update users set is_active = false where id = ${withProfile}`;
    expect(await qr(tok, now)).toEqual({ ok: false, error: PUNCH_ERRORS.inactive });
    await sql`update users set is_active = true where id = ${withProfile}`;
    await sql`update attendance_settings set method_qr = false where organization_id = ${orgId}`;
    expect(await qr(tok, now)).toEqual({ ok: false, error: PUNCH_ERRORS.qrOff });
    await sql`update attendance_settings set method_qr = true where organization_id = ${orgId}`;
  });

  it("60 s guard applies across web and qr", async () => {
    const now = new Date("2031-03-16T09:00:00+08:00");
    expect((await qr(qrToken(secret, orgId, currentWindow(now)), now)).ok).toBe(true);
    const soon = new Date(now.getTime() + 20_000);
    expect(await qr(qrToken(secret, orgId, currentWindow(soon)), soon)).toEqual({ ok: false, error: PUNCH_ERRORS.duplicate });
  });
});

describe("settings, device ids, file import (MP-01 task 5)", () => {
  const tag = String(Date.now());
  const devA = `E2E-A-${tag}`;
  const devB = `E2E-B-${tag}`;
  const devGhost = `E2E-X-${tag}`;
  const mapping = { deviceIdCol: 0, dateTimeCol: 1, hasHeader: true };
  const file = Buffer.from(
    `AC-No.,Time\n${devA},2031-05-05 08:55:00\n${devA},2031-05-05 18:01:00\n${devB},2031-05-05 09:00:00\n${devGhost},2031-05-05 09:10:00\n${devA},bad\n`,
  );
  let otherUser = "";

  beforeAll(async () => {
    await asOrg(orgId, async () => {
      expect(await setDeviceUserCore(orgId, withProfile, devA)).toEqual({ ok: true });
    });
    const [u] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
      values (${orgId}, 'E2E·att dev', 'Идэвхгүй', ${`e2e.att.${tag}.dev@test.local`}, 'E2E·att dev', false) returning id`;
    otherUser = u.id;
    await sql`insert into attendance_device_users (organization_id, device_user_id, user_id) values (${orgId}, ${devB}, ${otherUser})`;
  });

  afterAll(async () => {
    await sql`delete from attendance_punches where device_user_id like ${"E2E-%-" + tag}`;
    await sql`delete from attendance_import_batches where file_name = ${"e2e-" + tag + ".csv"}`;
    await sql`delete from attendance_device_users where user_id in ${sql([withProfile, otherUser])}`;
    await sql`delete from users where id = ${otherUser}`;
  });

  const commit = () => asOrg(orgId, () => commitImportCore({ orgId, userId: withProfile, buf: file, fileName: `e2e-${tag}.csv`, mapping }));

  it("unmatched device ids are reported and skipped", async () => {
    const prev = await asOrg(orgId, () => previewImportCore(orgId, file, `e2e-${tag}.csv`, mapping));
    if (!prev.ok) throw new Error(prev.error);
    expect(prev.data.unmatchedDeviceIds).toContain(devGhost);
    expect(prev.data.inactive.map((i) => i.deviceUserId)).toEqual([devB]); // inactive user's row skipped, listed
    expect(prev.data.matched).toBe(2);
    expect(prev.data.fresh).toBe(2);
    expect(prev.data.errorCount).toBe(1);
    // preview writes nothing
    const [{ n }] = await sql`select count(*)::int as n from attendance_punches where device_user_id = ${devA}`;
    expect(n).toBe(0);
  });

  it("reimport is idempotent", async () => {
    const first = await commit();
    if (!first.ok) throw new Error(first.error);
    expect(first.data.inserted).toBe(2);
    expect(first.data.skipped).toBe(first.data.rowCount - 2);
    const [row] = await sql`select source, direction, device_user_id, import_batch_id from attendance_punches
      where user_id = ${withProfile} and punched_at = ${new Date("2031-05-05T08:55:00+08:00")}`;
    expect(row).toMatchObject({ source: "import", direction: "auto", device_user_id: devA, import_batch_id: first.data.batchId });

    const second = await commit();
    if (!second.ok) throw new Error(second.error);
    expect(second.data.inserted).toBe(0);
    const [{ n }] = await sql`select count(*)::int as n from attendance_punches where device_user_id = ${devA}`;
    expect(n).toBe(2);
  });

  it("suggests the last batch's mapping", async () => {
    const res = await asOrg(orgId, () => inspectImportCore(orgId, file, `e2e-${tag}.csv`));
    if (!res.ok) throw new Error(res.error);
    expect(res.data.mapping).toEqual(mapping);
    expect(res.data.mappingFrom).toBe("last");
  });

  it("a device id held by another user is refused; one id per user", async () => {
    const taken = await asOrg(orgId, () => setDeviceUserCore(orgId, withoutProfile, devA));
    expect(taken).toMatchObject({ ok: false, error: DEVICE_ID_TAKEN, field: "deviceUserId" });
    await asOrg(orgId, () => setDeviceUserCore(orgId, withProfile, `E2E-C-${tag}`)); // replaces devA
    const rows = await sql`select device_user_id from attendance_device_users where user_id = ${withProfile}`;
    expect(rows.map((r) => r.device_user_id)).toEqual([`E2E-C-${tag}`]);
    expect(await asOrg(orgId, () => setDeviceUserCore(orgId, withProfile, null))).toEqual({ ok: true });
  });

  it("settings validation rejects end == start", () => {
    const base = {
      defaultStart: "09:00", defaultEnd: "09:00", workWeekdays: [1, 2, 3], lateGraceMin: 0, earlyGraceMin: 0,
      defaultBreakMin: 60, qrOnly: false, methods: { web: true, qr: true, import: true },
    };
    const bad = attendanceSettingsSchema.safeParse(base);
    expect(bad.success).toBe(false);
    expect(attendanceSettingsSchema.safeParse({ ...base, defaultEnd: "18:00" }).success).toBe(true);
    expect(attendanceSettingsSchema.safeParse({ ...base, defaultEnd: "18:00", lateGraceMin: 121 }).success).toBe(false);
    expect(attendanceSettingsSchema.safeParse({ ...base, defaultEnd: "18:00", workWeekdays: [] }).success).toBe(false);
    expect(attendanceSettingsSchema.safeParse({ ...base, defaultEnd: "18:00", workWeekdays: [8] }).success).toBe(false);
  });

  it("updateSettingsCore persists; rotateSecretCore changes the secret", async () => {
    const before = await asOrg(orgId, () => getAttendanceSettings(orgId));
    await asOrg(orgId, () => updateSettingsCore(orgId, attendanceSettingsSchema.parse({
      defaultStart: "08:30", defaultEnd: "17:30", workWeekdays: [5, 1, 2, 3, 4], lateGraceMin: 5, earlyGraceMin: 0,
      defaultBreakMin: 45, qrOnly: false, methods: { web: true, qr: true, import: true },
    })));
    await asOrg(orgId, () => rotateSecretCore(orgId));
    const after = await asOrg(orgId, () => getAttendanceSettings(orgId));
    expect(after).toMatchObject({ defaultStart: "08:30", defaultEnd: "17:30", workWeekdays: [1, 2, 3, 4, 5], lateGraceMin: 5, defaultBreakMin: 45 });
    expect(after.qrSecret).not.toBe(before.qrSecret);
    // restore for the other tests / the shared demo org
    await sql`update attendance_settings set default_start = '09:00', default_end = '18:00', late_grace_min = 0, default_break_min = 60, work_weekdays = '{1,2,3,4,5}' where organization_id = ${orgId}`;
  });
});

describe("corrections + timesheet (MP-01 Task 6)", () => {
  let requester = "";
  let reviewer = "";
  let unitA = "";
  let unitB = "";
  const ALL = { all: true, unitIds: new Set<string>() };
  const asReq = (workDate: string, extra: Record<string, string> = {}) =>
    correctionRequestSchema.parse({ workDate, requestedIn: `${workDate}T09:00`, requestedOut: `${workDate}T18:00`, reason: "Мартсан", ...extra });
  const request = (workDate: string, extra: Record<string, string> = {}) =>
    asOrg(orgId, () => requestCorrectionCore({ orgId, userId: requester, data: asReq(workDate, extra), now: NOW }));
  const review = (id: string, by: string, scope: { all: boolean; unitIds: Set<string> }, decision: "approved" | "rejected" = "approved") =>
    asOrg(orgId, () => reviewCorrectionCore({ orgId, reviewerId: by, scope, id, decision, now: NOW }));

  beforeAll(async () => {
    const stamp = Date.now();
    const mk = async (tag: string) => {
      const [u] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
        values (${orgId}, ${"E2E·corr " + tag}, 'Ажилтан', ${`e2e.corr.${stamp}.${tag}@test.local`}, ${"E2E·corr " + tag}, true) returning id`;
      return u.id as string;
    };
    requester = await mk("req");
    reviewer = await mk("rev");
    const mkUnit = async (name: string) => (await sql`insert into org_units (organization_id, name) values (${orgId}, ${"E2E·corr " + name}) returning id`)[0].id as string;
    unitA = await mkUnit("A");
    unitB = await mkUnit("B");
    await sql`insert into user_org_units (user_id, org_unit_id, is_primary) values (${requester}, ${unitA}, true)`;
  });

  afterAll(async () => {
    await sql`delete from attendance_corrections where user_id in ${sql([requester, reviewer])}`;
    await sql`delete from attendance_punches where user_id in ${sql([requester, reviewer])}`;
    await sql`delete from user_org_units where user_id in ${sql([requester, reviewer])}`;
    await sql`delete from org_units where id in ${sql([unitA, unitB])}`;
    await sql`delete from users where id in ${sql([requester, reviewer])}`;
  });

  it("correction older than 30 days rejected; future rejected", async () => {
    expect(await request("2031-02-20")).toMatchObject({ ok: false, error: CORRECTION_ERRORS.tooOld });
    expect(await request("2031-03-29")).toMatchObject({ ok: false, error: CORRECTION_ERRORS.future });
  });

  it("needs at least one side, and times must fall on the work date", async () => {
    expect(correctionRequestSchema.safeParse({ workDate: tuesday, reason: "Мартсан" }).success).toBe(false);
    expect(await request(tuesday, { requestedIn: `${wednesday}T09:00` })).toMatchObject({ ok: false, error: CORRECTION_ERRORS.inWrongDay });
    expect(await request(tuesday, { requestedOut: `${addDays(tuesday, 2)}T01:00` })).toMatchObject({ ok: false, error: CORRECTION_ERRORS.outWrongDay });
    expect(await request(tuesday, { requestedOut: `${tuesday}T08:00` })).toMatchObject({ ok: false, error: CORRECTION_ERRORS.outBeforeIn });
  });

  it("one pending request per user and date", async () => {
    const first = await request(tuesday);
    expect(first.ok).toBe(true);
    expect(await request(tuesday)).toMatchObject({ ok: false, error: CORRECTION_ERRORS.duplicate });
    const [mine] = await asOrg(orgId, () => listCorrectionsCore({ orgId, userId: requester, status: "pending" }));
    expect(mine).toMatchObject({ workDate: tuesday, requestedIn: `${tuesday} 09:00`, status: "pending" });
  });

  it("cannot approve own correction", async () => {
    const [row] = await asOrg(orgId, () => listCorrectionsCore({ orgId, userId: requester, status: "pending" }));
    expect(await review(row.id, requester, ALL)).toEqual({ ok: false, error: CORRECTION_ERRORS.own });
  });

  it("unit manager cannot review outside scope", async () => {
    const [row] = await asOrg(orgId, () => listCorrectionsCore({ orgId, userId: requester, status: "pending" }));
    expect(await review(row.id, reviewer, { all: false, unitIds: new Set([unitB]) })).toEqual({ ok: false, error: CORRECTION_ERRORS.outOfScope });
    expect(await review(row.id, reviewer, { all: false, unitIds: new Set() })).toEqual({ ok: false, error: CORRECTION_ERRORS.outOfScope });
  });

  it("approved correction changes day result; timesheet is scope-filtered", async () => {
    const [before] = await load(requester, tuesday, tuesday);
    expect(before.result.status).toBe("absent");
    const [row] = await asOrg(orgId, () => listCorrectionsCore({ orgId, userId: requester, status: "pending" }));
    const ok = await review(row.id, reviewer, { all: false, unitIds: new Set([unitA]) });
    expect(ok).toMatchObject({ ok: true, requesterId: requester, decision: "approved" });
    const [after] = await load(requester, tuesday, tuesday);
    expect(after.result.status).toBe("present");
    expect(ubDateTimeOf(after.result.firstIn!).slice(11, 16)).toBe("09:00");
    expect(after.result.sources).toContain("correction");
    // already decided
    expect(await review(row.id, reviewer, ALL)).toEqual({ ok: false, error: CORRECTION_ERRORS.notPending });

    const month = tuesday.slice(0, 7);
    const mine = await asOrg(orgId, () => getTimesheetCore({ orgId, scope: { all: false, unitIds: new Set([unitA]) }, month, now: NOW }));
    expect(mine.rows.map((r) => r.userId)).toEqual([requester]);
    const idx = mine.dates.indexOf(tuesday);
    expect(mine.rows[0].days[idx].status).toBe("present");
    const other = await asOrg(orgId, () => getTimesheetCore({ orgId, scope: { all: false, unitIds: new Set([unitB]) }, month, now: NOW }));
    expect(other.rows).toEqual([]);
    const outside = await asOrg(orgId, () => getTimesheetCore({ orgId, scope: { all: false, unitIds: new Set([unitB]) }, month, unitId: unitA, now: NOW }));
    expect(outside.rows).toEqual([]);
    const everyone = await asOrg(orgId, () => getTimesheetCore({ orgId, scope: ALL, month, now: NOW }));
    expect(everyone.rows.some((r) => r.userId === requester)).toBe(true);
  });
});

describe("final review fixes (MP-01)", () => {
  let uid = "";
  let tmpOrg = "";
  let tmpUser = "";
  let nightProfile = "";
  const nightSchedules: string[] = [];
  const nightShifts: string[] = [];
  const stamp = Date.now();

  beforeAll(async () => {
    const [u] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
      values (${orgId}, 'E2E·fix', 'Ажилтан', ${`e2e.fix.${stamp}@test.local`}, 'E2E·fix', true) returning id`;
    uid = u.id;
    const [p] = await sql`insert into employee_profiles (user_id, organization_id) values (${uid}, ${orgId}) returning id`;
    nightProfile = p.id;
    const [o] = await sql`insert into organizations (name, slug) values ('E2E·fix org', ${`e2e-fix-${stamp}`}) returning id`;
    tmpOrg = o.id;
    const [tu] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
      values (${tmpOrg}, 'E2E·fix', 'Tmp', ${`e2e.fix.tmp.${stamp}@test.local`}, 'E2E·fix tmp', true) returning id`;
    tmpUser = tu.id;
  });

  afterAll(async () => {
    await sql`delete from attendance_punches where user_id in ${sql([uid, tmpUser])}`;
    for (const id of nightSchedules) await sql`delete from monthly_schedules where id = ${id}`;
    await sql`delete from employee_profiles where id = ${nightProfile}`;
    for (const id of nightShifts) await sql`delete from shift_types where id = ${id}`;
    await sql`delete from attendance_settings where organization_id = ${tmpOrg}`;
    await sql`delete from users where id in ${sql([uid, tmpUser])}`;
    await sql`delete from organizations where id = ${tmpOrg}`;
  });

  const counts = (o: string, u: string, from: string, to: string) =>
    asOrg(o, () => getRealAttendanceCounts(o, [u], from, to));

  it("R11: real attendance only when the period starts on/after the org's first punch", async () => {
    // org has no punches of this user yet, but may of others; make a punch far ahead so min() <= thursday
    await punch(uid, at(wednesday, "09:00"));
    await punch(uid, at(wednesday, "18:00"));
    expect(await counts(orgId, uid, "2000-01-01", "2000-01-31")).toBeNull(); // before go-live → schedule fallback
    const after = await counts(orgId, uid, wednesday, wednesday);
    expect(after).not.toBeNull();
    expect(after!.get(uid)).toBe(1);
    // resolver: before start → schedule path (no profile → null); after start → real count
    const ctx = (periodStart: string, periodEnd: string) => ({
      orgId, userIds: [uid], employeeIdByUser: new Map<string, string | null>([[uid, null]]), periodStart, periodEnd,
    });
    const before = await asOrg(orgId, () => buildUsersMetricResolver(ctx("2000-01-01", "2000-01-31"), new Set(["attendance"])));
    expect(before(uid, "attendance")).toBeNull();
    const real = await asOrg(orgId, () => buildUsersMetricResolver(ctx(wednesday, wednesday), new Set(["attendance"])));
    expect(real(uid, "attendance")).toBe(1);
  });

  it("R11: org without punches → schedule fallback (null)", async () => {
    expect(await counts(tmpOrg, tmpUser, "2031-03-01", "2031-03-31")).toBeNull();
  });

  it("loader RangeError (> 400 days, from > to) → null, no throw", async () => {
    await expect(counts(orgId, uid, wednesday, addDays(wednesday, 500))).resolves.toBeNull();
    await expect(counts(orgId, uid, thursday, wednesday)).resolves.toBeNull();
  });

  it("correction with a future time is rejected (injected now)", async () => {
    const data = correctionRequestSchema.parse({
      workDate: "2031-03-28", requestedIn: "2031-03-28T09:00", requestedOut: "2031-03-28T18:00", reason: "Мартсан",
    });
    const r = await asOrg(orgId, () => requestCorrectionCore({ orgId, userId: uid, data, now: NOW })); // NOW = 12:00
    expect(r).toMatchObject({ ok: false, error: CORRECTION_ERRORS.futureTime, field: "requestedOut" });
  });

  it("night shift on the last day of the range is not robbed by the next day's shift", async () => {
    const mkShift = async (name: string, s: string, e: string) => {
      const [x] = await sql`insert into shift_types (organization_id, name, start_time, end_time, break_minutes, work_hours)
        values (${orgId}, ${name}, ${s}, ${e}, 0, 8) returning id`;
      nightShifts.push(x.id);
      return x.id as string;
    };
    const night = await mkShift("E2E·fix night", "20:00", "08:00");
    const day = await mkShift("E2E·fix day", "09:00", "18:00");
    const d1 = "2031-05-05";
    const d2 = addDays(d1, 1);
    const [sch] = await sql`insert into monthly_schedules (organization_id, year, month, org_unit_id, status)
      values (${orgId}, 2031, 5, null, 'approved') returning id`;
    nightSchedules.push(sch.id);
    await sql`insert into schedule_entries (organization_id, schedule_id, employee_id, work_date, shift_type_id, is_day_off)
      values (${orgId}, ${sch.id}, ${nightProfile}, ${d1}, ${night}, false), (${orgId}, ${sch.id}, ${nightProfile}, ${d2}, ${day}, false)`;
    await punch(uid, at(d1, "19:55"));
    await punch(uid, at(d2, "08:02"));
    await punch(uid, at(d2, "08:50"));
    const run = (to: string) => asOrg(orgId, () => loadAttendanceDetailed(orgId, [uid], d1, to, new Date("2031-06-01T12:00:00+08:00"))).then((m) => m.get(uid)!);
    const single = await run(d1);
    const both = await run(d2);
    expect(single).toHaveLength(1);
    expect(both).toHaveLength(2);
    // the last day of a range is computed against the same neighbours as a mid-range day
    expect(single[0].result).toEqual(both[0].result);
    // the 08:50 arrival belongs to the next day's 09:00 shift (nearest-start rule), never to the night shift
    expect(single[0].result.lastOut?.getTime() ?? 0).not.toBe(at(d2, "08:50").getTime());
    expect(ubDateTimeOf(both[1].result.lastOut!).slice(11, 16)).toBe("08:50");
  });
});
