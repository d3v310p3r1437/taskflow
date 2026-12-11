/**
 * Test seed — two organizations, one test user per role, realistic core data.
 * Idempotent: every insert is select-first by a natural key, so re-running yields
 * the same dataset. Dates are fixed (not "now") so screenshots stay stable.
 *
 * Prereq:  npm run db:push && npm run db:seed   (permissions + demo org)
 * Usage:   npm run db:seed:test
 *
 * Test accounts (password for all: TEST_PASSWORD below):
 *   <role>.<a|b>@test.local   role ∈ admin, hr, manager, emp1..emp4, quiz, former
 *   Super-admin stays admin@taskflow.mn from scripts/seed.ts.
 *
 * Refuses to run against the production DB (port 5432 / db "taskflow").
 */
import "dotenv/config";
import { randomUUID } from "crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "@better-auth/utils/password";
import * as schema from "../src/db/schema";
import { getDefaultUnitTypeValues } from "../src/lib/unit-types-defaults";
import { createDefaultRolesForOrg } from "../src/lib/default-roles";
import { createDefaultHolidaysForOrg } from "../src/lib/default-holidays";
import { seedBadgesForOrg } from "../src/lib/badges/seed";
import { QUIZ_TAKER_ROLE_NAME } from "../src/lib/quiz-taker-guard";

export const TEST_PASSWORD = "Test1234!";

// ── Production guard ─────────────────────────────────────────
const url = process.env.DATABASE_URL ?? "";
const parsed = (() => { try { return new URL(url); } catch { return null; } })();
if (!parsed) { console.error("❌ DATABASE_URL уншигдсангүй."); process.exit(1); }
const port = parsed.port || "5432";
const dbName = parsed.pathname.replace(/^\//, "");
if (port === "5432" || dbName === "taskflow" || !["localhost", "127.0.0.1"].includes(parsed.hostname)) {
  console.error(`❌ Энэ seed зөвхөн локал тест DB-д ажиллана (одоо: ${parsed.hostname}:${port}/${dbName}).`);
  process.exit(1);
}

const client = postgres(url);
const db = drizzle(client, { schema });
type Org = typeof schema.organizations.$inferSelect;

const UNIT_MANAGER_ROLE = "Нэгжийн удирдлага";
const UNIT_MANAGER_KEYS = [
  "hr:read:unit", "children:read:unit", "leave:read:unit", "leave:manage:unit",
  "evaluation:manage:unit", "okr:manage:unit", "review:manage:unit", "plan:manage:unit",
  "safety:manage:unit", "briefing:report:unit", "tasks:assign", "employee:read-own",
  // D-28: module report scopes formerly borrowed from hr:read:unit
  "kpi:read:unit", "quiz:report:unit", "request:report:unit",
  // 4.6c OKR report scope, 4.8 D-29 unit-scoped announcements (same as the rbac-sync transitions,
  // which only fire when sync creates the key — a fresh CI seed already has it)
  "okr:read:unit", "announcement:manage:unit",
];

// Plain employee: the system shows a "no role" screen to users with zero permissions
// (src/lib/no-access-guard.ts), so every real employee needs at least this role.
const EMPLOYEE_ROLE = "Ажилтан";
const CUSTOM_ROLES: Record<string, { keys: string[]; description: string }> = {
  [UNIT_MANAGER_ROLE]: { keys: UNIT_MANAGER_KEYS, description: "Тест: нэгжийн scope-той удирдлага" },
  [EMPLOYEE_ROLE]: { keys: ["employee:read-own"], description: "Тест: энгийн ажилтан (өөрийн бүртгэл)" },
};

// ── Helpers ──────────────────────────────────────────────────
async function getOrCreateOrg(slug: string, name: string, brandColor: string): Promise<Org> {
  let [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.slug, slug)).limit(1);
  if (!org) {
    [org] = await db.insert(schema.organizations).values({ name, slug, brandColor, category: "huviin" }).returning();
    await db.insert(schema.unitTypes).values(getDefaultUnitTypeValues(org.id));
    console.log("✅ Байгууллага:", name);
  }
  // Same defaults as createOrganization(); all idempotent.
  await createDefaultRolesForOrg(org.id);
  // owner client: public_holidays is RLS stage 3 — the routed app `db` has no org outside a request
  await createDefaultHolidaysForOrg(org.id, db);
  await seedBadgesForOrg(db as never, org.id);
  return org;
}

async function roleId(orgId: string, name: string): Promise<string> {
  const [r] = await db.select({ id: schema.roles.id }).from(schema.roles)
    .where(and(eq(schema.roles.organizationId, orgId), eq(schema.roles.name, name))).limit(1);
  if (!r) throw new Error(`Роль олдсонгүй: ${name}`);
  return r.id;
}

async function ensureCustomRole(orgId: string, name: string): Promise<string> {
  const def = CUSTOM_ROLES[name];
  let [r] = await db.select({ id: schema.roles.id }).from(schema.roles)
    .where(and(eq(schema.roles.organizationId, orgId), eq(schema.roles.name, name))).limit(1);
  if (!r) {
    [r] = await db.insert(schema.roles).values({
      organizationId: orgId, name, description: def.description, isSystem: false,
    }).returning({ id: schema.roles.id });
  }
  const perms = await db.select().from(schema.permissions);
  const byKey = new Map(perms.map((p) => [p.key, p.id]));
  const have = new Set((await db.select({ p: schema.rolePermissions.permissionId }).from(schema.rolePermissions)
    .where(eq(schema.rolePermissions.roleId, r.id))).map((x) => x.p));
  const missing = def.keys.map((k) => byKey.get(k)).filter((id): id is string => !!id && !have.has(id));
  if (missing.length) await db.insert(schema.rolePermissions).values(missing.map((permissionId) => ({ roleId: r.id, permissionId })));
  return r.id;
}

async function unit(orgId: string, code: string, name: string, parentId: string | null, typeName: string, orderIndex: number) {
  const [existing] = await db.select().from(schema.orgUnits)
    .where(and(eq(schema.orgUnits.organizationId, orgId), eq(schema.orgUnits.code, code))).limit(1);
  if (existing) return existing;
  const [t] = await db.select({ id: schema.unitTypes.id }).from(schema.unitTypes)
    .where(and(eq(schema.unitTypes.organizationId, orgId), eq(schema.unitTypes.name, typeName))).limit(1);
  const [u] = await db.insert(schema.orgUnits).values({
    organizationId: orgId, code, name, parentId, unitTypeId: t?.id ?? null, orderIndex, isActive: true,
  }).returning();
  return u;
}

async function position(orgId: string, name: string, positionType: string, orgUnitId: string | null, sortOrder: number) {
  const [existing] = await db.select().from(schema.positions)
    .where(and(eq(schema.positions.organizationId, orgId), eq(schema.positions.name, name))).limit(1);
  if (existing) return existing;
  const [p] = await db.insert(schema.positions).values({ organizationId: orgId, name, positionType, orgUnitId, sortOrder }).returning();
  return p;
}

let passwordHash: string;

interface UserSpec {
  key: string; lastName: string; firstName: string; gender: "male" | "female"; birthDate: string;
  roles: string[]; unitId: string; positionId: string; isManager?: boolean; active?: boolean;
  profileStatus?: "active" | "on_leave" | "archive"; appointedDate: string;
}

async function user(org: Org, suffix: string, s: UserSpec) {
  const email = `${s.key}.${suffix}@test.local`;
  let [u] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (!u) {
    [u] = await db.insert(schema.users).values({
      organizationId: org.id, email, lastName: s.lastName, firstName: s.firstName,
      name: `${s.lastName.charAt(0)}.${s.firstName}`, gender: s.gender, birthDate: s.birthDate,
      emailVerified: true, passwordHash, isActive: s.active ?? true,
    }).returning();
    await db.insert(schema.accounts).values({
      id: randomUUID(), userId: u.id, accountId: u.id, providerId: "credential", password: passwordHash,
    });
  }
  for (const rName of s.roles) {
    const rid = CUSTOM_ROLES[rName] ? await ensureCustomRole(org.id, rName) : await roleId(org.id, rName);
    const [has] = await db.select({ id: schema.userRoles.id }).from(schema.userRoles)
      .where(and(eq(schema.userRoles.userId, u.id), eq(schema.userRoles.roleId, rid))).limit(1);
    if (!has) await db.insert(schema.userRoles).values({ userId: u.id, roleId: rid });
  }
  const [uou] = await db.select({ id: schema.userOrgUnits.id }).from(schema.userOrgUnits)
    .where(and(eq(schema.userOrgUnits.userId, u.id), eq(schema.userOrgUnits.orgUnitId, s.unitId))).limit(1);
  if (!uou && (s.active ?? true)) {
    await db.insert(schema.userOrgUnits).values({
      userId: u.id, orgUnitId: s.unitId, positionId: s.positionId, isPrimary: true, isManager: s.isManager ?? false,
    });
  }
  let [profile] = await db.select().from(schema.employeeProfiles).where(eq(schema.employeeProfiles.userId, u.id)).limit(1);
  if (!profile) {
    [profile] = await db.insert(schema.employeeProfiles).values({
      userId: u.id, organizationId: org.id, gender: s.gender, birthDate: s.birthDate,
      citizenship: "Монгол", profileStatus: s.profileStatus ?? "active",
    }).returning();
    await db.insert(schema.employeeAppointments).values({
      employeeId: profile.id, organizationId: org.id, appointmentType: "tomilgoo", appointmentSubtype: "undsen",
      orgUnitId: s.unitId, positionId: s.positionId, appointedDate: s.appointedDate,
      isCurrent: s.profileStatus !== "archive", endDate: s.profileStatus === "archive" ? "2026-09-30" : null,
    });
  }
  return { user: u, profile };
}

async function seedOrg(org: Org, suffix: "a" | "b", names: { hq: string; d1: string; d2: string }) {
  const hq = await unit(org.id, `T${suffix.toUpperCase()}-HQ`, names.hq, null, "Газ", 0);
  const d1 = await unit(org.id, `T${suffix.toUpperCase()}-D1`, names.d1, hq.id, "Хэлтэс", 0);
  const d2 = await unit(org.id, `T${suffix.toUpperCase()}-D2`, names.d2, hq.id, "Хэлтэс", 1);

  const pDir = await position(org.id, "Тест — Захирал", "u", hq.id, 0);
  const pHead = await position(org.id, "Тест — Хэлтсийн дарга", "u", d1.id, 1);
  const pSenior = await position(org.id, "Тест — Ахлах мэргэжилтэн", "g", d1.id, 2);
  const pSpec = await position(org.id, "Тест — Мэргэжилтэн", "g", d1.id, 3);
  const pHr = await position(org.id, "Тест — Хүний нөөцийн мэргэжилтэн", "g", d2.id, 4);

  const U = (s: Omit<UserSpec, "appointedDate"> & { appointedDate?: string }) =>
    user(org, suffix, { appointedDate: "2020-01-15", ...s });

  const admin   = await U({ key: "admin",   lastName: "Бат",     firstName: "Админ",    gender: "male",   birthDate: "1980-03-10", roles: ["org-admin"], unitId: hq.id, positionId: pDir.id, isManager: true });
  const hr      = await U({ key: "hr",      lastName: "Дорж",    firstName: "Сараа",    gender: "female", birthDate: "1988-07-21", roles: ["Хүний нөөцийн ажилтан"], unitId: d2.id, positionId: pHr.id });
  const manager = await U({ key: "manager", lastName: "Ганбаатар", firstName: "Тэмүүлэн", gender: "male", birthDate: "1966-02-05", roles: [UNIT_MANAGER_ROLE], unitId: d1.id, positionId: pHead.id, isManager: true }); // near retirement
  const emp1    = await U({ key: "emp1",    lastName: "Болд",    firstName: "Анар",     gender: "male",   birthDate: "1995-11-02", roles: [EMPLOYEE_ROLE], unitId: d1.id, positionId: pSpec.id, appointedDate: "2022-04-01" });
  const emp2    = await U({ key: "emp2",    lastName: "Сүх",     firstName: "Номин",    gender: "female", birthDate: "1992-05-14", roles: [EMPLOYEE_ROLE], unitId: d1.id, positionId: pSpec.id });
  const emp3    = await U({ key: "emp3",    lastName: "Энх",     firstName: "Мөнхзул",  gender: "female", birthDate: "1993-09-30", roles: [EMPLOYEE_ROLE], unitId: d1.id, positionId: pSenior.id, profileStatus: "on_leave" });
  const emp4    = await U({ key: "emp4",    lastName: "Пүрэв",   firstName: "Хулан",    gender: "female", birthDate: "1960-01-20", roles: [EMPLOYEE_ROLE], unitId: d1.id, positionId: pSpec.id }); // past retirement age
  await U({ key: "quiz",   lastName: "Тест",   firstName: "Өгөгч",  gender: "male",   birthDate: "2000-06-06", roles: [QUIZ_TAKER_ROLE_NAME], unitId: d2.id, positionId: pSpec.id });
  await U({ key: "former", lastName: "Гарсан", firstName: "Ажилтан", gender: "male",  birthDate: "1990-12-12", roles: [EMPLOYEE_ROLE], unitId: d1.id, positionId: pSpec.id, active: false, profileStatus: "archive", appointedDate: "2021-03-01" });

  // emp3: maternity leave; emp2 covers as "хүний оронд түр"; emp4 additionally "хавсран" (U-08/U-13 cases)
  const [leave] = await db.select({ id: schema.employeeLeaves.id }).from(schema.employeeLeaves)
    .where(eq(schema.employeeLeaves.profileId, emp3.profile.id)).limit(1);
  if (!leave) {
    await db.insert(schema.employeeLeaves).values({
      organizationId: org.id, profileId: emp3.profile.id, leaveType: "maternity",
      startDate: "2026-08-01", expectedEndDate: "2027-01-31", status: "active", reason: "Тест: жирэмсний амралт",
    });
    for (const [cover, subtype] of [[emp2, "hunii_oron_tur"], [emp4, "havsran"]] as const) {
      await db.insert(schema.employeeAppointments).values({
        employeeId: cover.profile.id, organizationId: org.id, appointmentType: "tomilgoo", appointmentSubtype: subtype,
        orgUnitId: d1.id, positionId: pSenior.id, appointedDate: "2026-08-01", isCurrent: true,
        coversUserId: emp3.profile.id,
      });
    }
    await db.insert(schema.employeeChildren).values([
      { employeeId: emp3.profile.id, organizationId: org.id, lastName: "Батын", firstName: "Тэмүүжин", birthDate: "2026-08-10", gender: "male" },
      { employeeId: emp3.profile.id, organizationId: org.id, lastName: "Батын", firstName: "Анужин", birthDate: "2009-04-03", gender: "female" },
      { employeeId: emp1.profile.id, organizationId: org.id, lastName: "Анарын", firstName: "Билгүүн", birthDate: "2021-02-17", gender: "male" },
    ]);
  }

  // Tasks (fixed dates; one overdue, one submitted, one closed). emp1's open task is due far in the future:
  // a near date (was 2026-11-20) turned overdue as the calendar moved on and put the overdue modal over
  // every page of the employee e2e flows.
  const taskRows = [
    { title: "Тест: Сарын тайлан бэлтгэх", assignedTo: emp1.user.id, status: "new", priority: "normal", dueDate: new Date("2027-12-31T09:00:00+08:00") },
    { title: "Тест: Гэрээний төсөл хянах", assignedTo: emp1.user.id, status: "submitted", priority: "urgent", dueDate: new Date("2026-11-10T18:00:00+08:00") },
    { title: "Тест: Хугацаа хэтэрсэн даалгавар", assignedTo: emp2.user.id, status: "new", priority: "very_urgent", dueDate: new Date("2026-10-15T18:00:00+08:00") },
    { title: "Тест: Хаагдсан даалгавар", assignedTo: emp2.user.id, status: "closed", priority: "normal", dueDate: new Date("2026-10-01T18:00:00+08:00"), starRating: 4, closedAt: new Date("2026-09-30T15:00:00+08:00") },
  ];
  for (const t of taskRows) {
    const [has] = await db.select({ id: schema.tasks.id }).from(schema.tasks)
      .where(and(eq(schema.tasks.organizationId, org.id), eq(schema.tasks.title, t.title))).limit(1);
    if (!has) await db.insert(schema.tasks).values({ ...t, organizationId: org.id, batchId: randomUUID(), assignedBy: manager.user.id, orgUnitId: d1.id });
    else await db.update(schema.tasks).set({ dueDate: t.dueDate }).where(eq(schema.tasks.id, has.id)); // keep fixture dates as defined
  }

  // Meeting + assignments
  const mTitle = "Тест: Удирдлагын шуурхай хурал";
  let [meeting] = await db.select().from(schema.meetings)
    .where(and(eq(schema.meetings.organizationId, org.id), eq(schema.meetings.title, mTitle))).limit(1);
  if (!meeting) {
    [meeting] = await db.insert(schema.meetings).values({ organizationId: org.id, title: mTitle, meetingDate: "2026-10-28", meetingNo: "Т-01", createdBy: admin.user.id }).returning();
    const [a1] = await db.insert(schema.meetingAssignments).values({ organizationId: org.id, meetingId: meeting.id, content: "Төсвийн гүйцэтгэлийг танилцуулах", dueDate: "2026-11-15", createdBy: admin.user.id }).returning();
    await db.insert(schema.meetingAssignmentTargets).values([
      { organizationId: org.id, assignmentId: a1.id, assigneeUserId: emp1.user.id, sourceType: "user", status: "assigned" },
      { organizationId: org.id, assignmentId: a1.id, assigneeUserId: manager.user.id, sourceType: "position", sourcePositionId: pHead.id, status: "submitted", fulfillmentText: "Танилцуулга бэлэн болсон.", submittedAt: new Date("2026-11-02T10:00:00+08:00") },
    ]).onConflictDoNothing();
  }

  // Announcements
  for (const a of [
    { title: "Тест: Байгууллагын нийт зарлал", content: "<p>Тест зарлалын агуулга.</p>", priority: "normal", isPinned: false },
    { title: "Тест: Яаралтай мэдээлэл", content: "<p>Яаралтай тест зарлал.</p>", priority: "urgent", isPinned: true },
  ]) {
    const [has] = await db.select({ id: schema.announcements.id }).from(schema.announcements)
      .where(and(eq(schema.announcements.organizationId, org.id), eq(schema.announcements.title, a.title))).limit(1);
    if (!has) await db.insert(schema.announcements).values({ ...a, organizationId: org.id, authorId: hr.user.id, audienceType: "all" });
  }

  // Annual leave requests
  const [lr] = await db.select({ id: schema.annualLeaveRequests.id }).from(schema.annualLeaveRequests)
    .where(eq(schema.annualLeaveRequests.employeeId, emp1.profile.id)).limit(1);
  if (!lr) {
    await db.insert(schema.annualLeaveRequests).values([
      { organizationId: org.id, employeeId: emp1.profile.id, requestedBy: emp1.user.id, startDate: "2026-12-01", endDate: "2026-12-05", workDays: 5, status: "pending", reason: "Тест: ээлжийн амралт" },
      { organizationId: org.id, employeeId: emp2.profile.id, requestedBy: emp2.user.id, startDate: "2026-07-06", endDate: "2026-07-17", workDays: 10, status: "approved", reviewedBy: hr.user.id, reviewedAt: new Date("2026-06-20T10:00:00+08:00") },
    ]);
  }

  // Notifications (one read, one unread)
  const [n] = await db.select({ id: schema.notifications.id }).from(schema.notifications)
    .where(eq(schema.notifications.userId, emp1.user.id)).limit(1);
  if (!n) {
    await db.insert(schema.notifications).values([
      { organizationId: org.id, userId: emp1.user.id, type: "task_assigned", title: "Шинэ даалгавар", body: "Т.Ганбаатар танд даалгавар өглөө.", link: "/tasks", isRead: false },
      { organizationId: org.id, userId: emp1.user.id, type: "announcement", title: "Шинэ зарлал", body: "С.Дорж зарлал нийтэллээ.", link: "/announcements", isRead: true },
    ]);
  }
  console.log(`✅ ${org.name}: нэгж 3, албан тушаал 5, хэрэглэгч 9, даалгавар/хурал/зарлал/амралт/мэдэгдэл`);
}

async function main() {
  const permCount = (await db.select({ id: schema.permissions.id }).from(schema.permissions)).length;
  if (permCount === 0) { console.error("❌ Эхлээд `npm run db:seed` ажиллуулна уу."); process.exit(1); }
  passwordHash = await hashPassword(TEST_PASSWORD);

  const orgA = await getOrCreateOrg("taskflow-demo", "TaskFlow Demo", "#6366f1");
  const orgB = await getOrCreateOrg("test-org-b", "Тест Байгууллага Б", "#0d9488");
  await seedOrg(orgA, "a", { hq: "Тест төв газар А", d1: "Тест санхүүгийн хэлтэс А", d2: "Тест хүний нөөцийн хэлтэс А" });
  await seedOrg(orgB, "b", { hq: "Тест төв газар Б", d1: "Тест борлуулалтын хэлтэс Б", d2: "Тест захиргааны хэлтэс Б" });

  console.log(`\nТест хэрэглэгчид: <admin|hr|manager|emp1..emp4|quiz|former>.<a|b>@test.local — нууц үг: ${TEST_PASSWORD}`);
  await client.end();
  process.exit(0);
}

main().catch((err) => { console.error("Seed-test алдаа:", err); process.exit(1); });
