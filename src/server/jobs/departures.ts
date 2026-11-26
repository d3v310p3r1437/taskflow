// Q-35 / HR-003: an employee who leaves loses access on the departure date, and whoever takes
// over gets a handover list. Deliberately NOT a "use server" module (SEC-001): called from the
// server layout (daily sweep) and from terminateEmployment.
//
// - Departure date = latest employment_history.end_date of a termination; the profile is archived
//   and no current appointment remains. From the day AFTER that date (D-30; UB, the DB session zone):
//   users.is_active = false + every session revoked + audit. Historic scores stay untouched.
// - Handover (at termination): counts of the person's open tasks, meeting assignments, requests
//   and personal OKRs go to the managers (is_manager) of the unit they left, or HR when it has none.
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  users, userOrgUnits, tasks, meetingAssignmentTargets, serviceRequests, okrObjectives,
} from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { notifySystem } from "@/lib/notify";
import { revokeUserSessions } from "@/lib/auth/revoke";
import { formatShortName } from "@/lib/utils/format-short-name";
import { usersWithPermission } from "@/server/queries/permission-holders";
import { handoverSummary, type OpenItems } from "@/lib/hr/handover";
import { liveMeetingTarget } from "@/lib/meetings/live";

const orgDailyCache = new Map<string, string>(); // orgId → UB "YYYY-MM-DD"


const OPEN_TASK = ["new", "in_progress", "submitted", "returned"] as const;

export async function countOpenItems(orgId: string, userId: string): Promise<OpenItems> {
  const count = sql<number>`cast(count(*) as integer)`;
  const [[a], [g], [m], [r], [o]] = await Promise.all([
    db.select({ n: count }).from(tasks)
      .where(and(eq(tasks.organizationId, orgId), eq(tasks.assignedTo, userId), inArray(tasks.status, [...OPEN_TASK]))),
    db.select({ n: count }).from(tasks)
      .where(and(eq(tasks.organizationId, orgId), eq(tasks.assignedBy, userId), inArray(tasks.status, [...OPEN_TASK]))),
    db.select({ n: count }).from(meetingAssignmentTargets)
      .where(and(eq(meetingAssignmentTargets.organizationId, orgId), eq(meetingAssignmentTargets.assigneeUserId, userId), ne(meetingAssignmentTargets.status, "evaluated"), liveMeetingTarget)),
    db.select({ n: count }).from(serviceRequests)
      .where(and(eq(serviceRequests.organizationId, orgId), eq(serviceRequests.assigneeId, userId), inArray(serviceRequests.status, ["new", "in_progress"]))),
    db.select({ n: count }).from(okrObjectives)
      .where(and(eq(okrObjectives.organizationId, orgId), eq(okrObjectives.ownerUserId, userId), eq(okrObjectives.status, "active"))),
  ]);
  return { tasksAssigned: a?.n ?? 0, tasksGiven: g?.n ?? 0, meetingTargets: m?.n ?? 0, requests: r?.n ?? 0, okr: o?.n ?? 0 };
}

/** Handover notice to the managers of the unit the person left (HR when none). Never throws. */
export async function notifyHandover(args: {
  orgId: string; userId: string; personName: string; orgUnitId: string | null; actorName: string | null;
}): Promise<void> {
  try {
    const summary = handoverSummary(await countOpenItems(args.orgId, args.userId));
    let recipients: string[] = [];
    if (args.orgUnitId) {
      const managers = await db
        .selectDistinct({ id: userOrgUnits.userId })
        .from(userOrgUnits)
        .innerJoin(users, eq(users.id, userOrgUnits.userId))
        .where(and(
          eq(userOrgUnits.orgUnitId, args.orgUnitId),
          eq(userOrgUnits.isManager, true),
          eq(users.isActive, true),
          ne(users.id, args.userId),
        ));
      recipients = managers.map((r) => r.id);
    }
    if (recipients.length === 0) recipients = await usersWithPermission(args.orgId, "hr:write");
    const by = args.actorName ? `${args.actorName} ` : "";
    void notifySystem({
      organizationId: args.orgId,
      userIds: recipients.filter((id) => id !== args.userId),
      type: "employee_handover",
      title: "Ажлаас гарсан ажилтны хүлээлцэх зүйлс",
      body: summary
        ? `${by}${args.personName}-ийг ажлаас чөлөөллөө. Шилжүүлэх нээлттэй зүйлс: ${summary}.`
        : `${by}${args.personName}-ийг ажлаас чөлөөллөө. Шилжүүлэх нээлттэй зүйл алга.`,
      link: `/hr/${args.userId}`,
    });
  } catch (err) {
    console.error("[departures] handover notice failed:", err);
  }
}

/** Deactivate users whose departure date has come (archived, no current appointment). */
async function findDeparted(orgId: string, onlyUserIds?: string[]): Promise<Departed[]> {
  // RLS: the super-admin exclusion reads user_roles/roles → run in the organization context
  const rows = await withOrg(orgId, (tx) => tx.execute(sql`
    select u.id, u.last_name as "lastName", u.first_name as "firstName"
    from users u
    join employee_profiles p on p.user_id = u.id
    where u.organization_id = ${orgId}
      and u.is_active = true
      and p.profile_status = 'archive'
      and not exists (select 1 from employee_appointments a where a.employee_id = p.id and a.is_current)
      and (select max(h.end_date) from employment_history h
           where h.employee_id = p.id and h.termination_type is not null) < CURRENT_DATE  -- D-30: the last day is still worked
      and not exists (select 1 from user_roles ur join roles r on r.id = ur.role_id
                      where ur.user_id = u.id and r.is_system and r.name = 'super-admin')
      ${onlyUserIds?.length ? sql`and u.id in (${sql.join(onlyUserIds.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``}
  `));
  return rows as unknown as Departed[];
}

export type Departed = { id: string; lastName: string; firstName: string };

export async function deactivateDeparted(orgId: string, onlyUserIds?: string[]): Promise<Departed[]> {
  const departed = await findDeparted(orgId, onlyUserIds);
  if (departed.length === 0) return [];
  const ids = departed.map((d) => d.id);
  // withOrg: the re-check reads employee_profiles/appointments (RLS stage 2) — without the org
  // context NOT EXISTS would see no appointment and deactivate a re-hired user.
  const changedIds = await withOrg(orgId, async (tx) => {
    // Re-check at write time: a re-hire (new current appointment) in between keeps the user active
    const changed = await tx.update(users).set({ isActive: false, updatedAt: new Date() })
      .where(and(
        inArray(users.id, ids),
        eq(users.isActive, true),
        sql`not exists (select 1 from employee_profiles p join employee_appointments a on a.employee_id = p.id
                        where p.user_id = ${users.id} and a.is_current)`,
      ))
      .returning({ id: users.id });
    await revokeUserSessions(changed.map((c) => c.id), tx); // Q-23: signed out everywhere
    return changed.map((c) => c.id);
  });
  const done = departed.filter((d) => changedIds.includes(d.id));
  for (const d of done) {
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: null,
      actorName: "Систем",
      action: "employee.deactivated",
      targetType: "user",
      targetId: d.id,
      targetLabel: formatShortName(d.lastName, d.firstName),
      summary: `${formatShortName(d.lastName, d.firstName)} — ажлаас гарах огноо ирсэн тул нэвтрэх эрх хаагдлаа (Q-35)`,
      metadata: { reason: "departure_date" },
    });
  }
  return done;
}

/** Daily lazy sweep per organization (no job queue — same pattern as checkLeaveReturns). */
export async function checkDepartures(_userId: string, orgId: string): Promise<void> {
  try {
    const [{ today }] = (await db.execute(sql`SELECT CURRENT_DATE::text AS today`)) as unknown as { today: string }[];
    if (orgDailyCache.get(orgId) === today) return;
    orgDailyCache.set(orgId, today);

    const departed = await deactivateDeparted(orgId);
    if (departed.length === 0) return;
    const names = departed.map((d) => formatShortName(d.lastName, d.firstName));
    void notifySystem({
      organizationId: orgId,
      userIds: await usersWithPermission(orgId, "hr:write"),
      type: "employee_departed",
      title: "Ажлаас гарсан ажилтны эрх хаагдлаа",
      body: `Гарах огноо ирсэн ${names.length} ажилтны нэвтрэх эрх хаагдлаа: ${names.join(", ")}.`,
      link: "/hr",
    });
  } catch (err) {
    console.error("[departures] sweep failed:", err);
  }
}

