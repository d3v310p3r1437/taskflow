// Server-only query helpers (NOT a "use server" module): annual-leave overlap / conflict rules.
// Shared by the leave-rules UI checks and the server-side enforcement in annual-leave.ts (Q-41).
import { eq, and, or, inArray, lte, gte } from "drizzle-orm";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  annualLeaveRequests,
  leaveOverlapRules,
  leaveConflictPairs,
  employeeProfiles,
  employeeAppointments,
  users,
} from "@/db/schema";
import { PRIMARY_SUBTYPES } from "@/lib/hr/appointment-subtype";

export type ConflictResult = {
  exceedsMax:          boolean;
  approvedCount:       number;
  pendingCount:        number;
  maxConcurrent:       number | null;
  conflictPairWarnings: Array<{ name: string; status: "approved" | "pending" }>;
};

/**
 * Q-41 "давхцал = хориг + HR давах": the unit's concurrent-leave cap is already reached by approved
 * leaves, or a conflict-pair partner has an APPROVED overlapping leave. Pending ones only warn.
 */
export function isBlockingConflict(r: ConflictResult | null): boolean {
  if (!r) return false;
  return r.exceedsMax || r.conflictPairWarnings.some((w) => w.status === "approved");
}

/** The employee's primary unit: a current primary-subtype appointment (undsen first), else any current one. */
export async function primaryUnitOf(profileId: string, orgId: string): Promise<string | null> {
  const apts = await withOrg(orgId, (tx) => tx
    .select({
      orgUnitId:          employeeAppointments.orgUnitId,
      appointmentSubtype: employeeAppointments.appointmentSubtype,
    })
    .from(employeeAppointments)
    .where(and(eq(employeeAppointments.employeeId, profileId), eq(employeeAppointments.isCurrent, true))));
  const isPrimary = (s: string | null) => !s || (PRIMARY_SUBTYPES as readonly string[]).includes(s);
  const primary =
    apts.find((a) => a.appointmentSubtype === "undsen") ??
    apts.find((a) => isPrimary(a.appointmentSubtype)) ??
    apts[0];
  return primary?.orgUnitId ?? null;
}

// ── Internal conflict-check core ──────────────────────────────────

export async function checkConflictsCore(
  orgId:            string, // the employee's organization (RLS context for annual_leave_requests)
  orgUnitId:        string,
  startDate:        string,
  endDate:          string,
  excludeProfileId: string | null,
): Promise<ConflictResult> {
  // 1. Max-concurrent rule for this unit
  const [rule] = await db
    .select({ maxConcurrent: leaveOverlapRules.maxConcurrent })
    .from(leaveOverlapRules)
    .where(eq(leaveOverlapRules.orgUnitId, orgUnitId))
    .limit(1);

  const maxConcurrent = rule?.maxConcurrent ?? null;

  // 2. All current employees in the unit (deduplicated, excluding self)
  const aptRows = await withOrg(orgId, (tx) => tx
    .select({ employeeId: employeeAppointments.employeeId })
    .from(employeeAppointments)
    .where(and(
      eq(employeeAppointments.orgUnitId, orgUnitId),
      eq(employeeAppointments.isCurrent, true),
    )));

  const unitProfileIds = [...new Set(aptRows.map((a) => a.employeeId))]
    .filter((id) => id !== excludeProfileId);

  let approvedCount = 0;
  let pendingCount  = 0;

  if (unitProfileIds.length > 0) {
    // 3. Overlapping approved + pending leaves (unique employees, not unique rows)
    const leaveRows = await withOrg(orgId, (tx) => tx
      .select({
        employeeId: annualLeaveRequests.employeeId,
        status:     annualLeaveRequests.status,
      })
      .from(annualLeaveRequests)
      .where(and(
        inArray(annualLeaveRequests.employeeId, unitProfileIds),
        inArray(annualLeaveRequests.status, ["approved", "pending"]),
        lte(annualLeaveRequests.startDate, endDate),
        gte(annualLeaveRequests.endDate, startDate),
      )));

    const approvedProfiles = new Set(leaveRows.filter((r) => r.status === "approved").map((r) => r.employeeId));
    const pendingProfiles  = new Set(leaveRows.filter((r) => r.status === "pending").map((r) => r.employeeId));
    approvedCount = approvedProfiles.size;
    pendingCount  = pendingProfiles.size;
  }

  // 4. Conflict pairs for this employee
  const conflictPairWarnings: ConflictResult["conflictPairWarnings"] = [];

  if (excludeProfileId) {
    const pairs = await db
      .select({ profileId1: leaveConflictPairs.profileId1, profileId2: leaveConflictPairs.profileId2 })
      .from(leaveConflictPairs)
      .where(and(
        eq(leaveConflictPairs.orgUnitId, orgUnitId),
        or(
          eq(leaveConflictPairs.profileId1, excludeProfileId),
          eq(leaveConflictPairs.profileId2, excludeProfileId),
        ),
      ));

    const pairedIds = [...new Set(pairs.map((p) =>
      p.profileId1 === excludeProfileId ? p.profileId2 : p.profileId1,
    ))];

    if (pairedIds.length > 0) {
      const pairedLeaves = await withOrg(orgId, (tx) => tx
        .select({ employeeId: annualLeaveRequests.employeeId, status: annualLeaveRequests.status })
        .from(annualLeaveRequests)
        .where(and(
          inArray(annualLeaveRequests.employeeId, pairedIds),
          inArray(annualLeaveRequests.status, ["approved", "pending"]),
          lte(annualLeaveRequests.startDate, endDate),
          gte(annualLeaveRequests.endDate, startDate),
        )));

      if (pairedLeaves.length > 0) {
        const nameRows = await withOrg(orgId, (tx) => tx
          .select({ id: employeeProfiles.id, lastName: users.lastName, firstName: users.firstName })
          .from(employeeProfiles)
          .innerJoin(users, eq(employeeProfiles.userId, users.id))
          .where(inArray(employeeProfiles.id, [...new Set(pairedLeaves.map((r) => r.employeeId))])));

        const nameMap = new Map(nameRows.map((r) => [
          r.id,
          `${r.lastName?.charAt(0) ?? ""}. ${r.firstName ?? ""}`,
        ]));

        for (const leave of pairedLeaves) {
          const name = nameMap.get(leave.employeeId);
          if (name) {
            conflictPairWarnings.push({ name, status: leave.status as "approved" | "pending" });
          }
        }
      }
    }
  }

  return {
    exceedsMax: maxConcurrent !== null && approvedCount >= maxConcurrent,
    approvedCount,
    pendingCount,
    maxConcurrent,
    conflictPairWarnings,
  };
}

