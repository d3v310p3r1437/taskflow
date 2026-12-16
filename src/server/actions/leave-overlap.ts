"use server";

import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { annualLeaveRequests, employeeProfiles, users, userOrgUnits } from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { isValidDateStr } from "@/lib/utils/tz";
import { requireModule } from "@/lib/modules/state";

export type LeaveOverlap = { userId: string; name: string; startDate: string; endDate: string };

const inputSchema = z.object({
  dueDate:     z.string().refine(isValidDateStr),
  userIds:     z.array(z.string().uuid()).max(500).default([]),
  positionIds: z.array(z.string().uuid()).max(200).default([]),
});

/**
 * LEAVE-011 / Q-40: assignees who are on APPROVED annual leave on the due date. Assigning is
 * still allowed — the forms only warn. Positions are resolved to their active holders (the same
 * snapshot the meeting assignment uses).
 */
export async function getLeaveOverlaps(input: unknown): Promise<LeaveOverlap[]> {
  await requireModule("leave");
  await requireSession();
  const orgId = await getSessionOrgId();
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return [];
  const { dueDate, userIds, positionIds } = parsed.data;

  const fromPositions = positionIds.length
    ? await db
        .selectDistinct({ userId: userOrgUnits.userId })
        .from(userOrgUnits)
        .innerJoin(users, eq(users.id, userOrgUnits.userId))
        .where(and(inArray(userOrgUnits.positionId, positionIds), eq(users.organizationId, orgId), eq(users.isActive, true)))
    : [];
  const ids = [...new Set([...userIds, ...fromPositions.map((r) => r.userId)])];
  if (ids.length === 0) return [];

  const profiles = await withOrg(orgId, (tx) => tx
    .select({ id: employeeProfiles.id, userId: employeeProfiles.userId, lastName: users.lastName, firstName: users.firstName })
    .from(employeeProfiles)
    .innerJoin(users, eq(users.id, employeeProfiles.userId))
    .where(and(inArray(employeeProfiles.userId, ids), eq(employeeProfiles.organizationId, orgId))));
  if (profiles.length === 0) return [];

  const leaves = await withOrg(orgId, (tx) => tx
    .select({ employeeId: annualLeaveRequests.employeeId, startDate: annualLeaveRequests.startDate, endDate: annualLeaveRequests.endDate })
    .from(annualLeaveRequests)
    .where(and(
      inArray(annualLeaveRequests.employeeId, profiles.map((p) => p.id)),
      eq(annualLeaveRequests.status, "approved"),
      lte(annualLeaveRequests.startDate, dueDate),
      gte(annualLeaveRequests.endDate, dueDate),
    )));

  const byProfile = new Map(profiles.map((p) => [p.id, p]));
  return leaves.flatMap((l) => {
    const p = byProfile.get(l.employeeId);
    return p?.userId ? [{ userId: p.userId, name: `${p.lastName} ${p.firstName}`, startDate: l.startDate, endDate: l.endDate }] : [];
  });
}
