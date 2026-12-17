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
