import { and, eq, exists, gte, inArray, lte, or, sql } from "drizzle-orm";
import { withOrg } from "@/db/with-org";
import { annualLeaveRequests } from "@/db/schema/annual-leave";
import { employeeLeaves } from "@/db/schema/employee-employment";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { users } from "@/db/schema";

/** Which of these users have an approved annual or HR leave touching from..to. */
export async function usersOnLeave(orgId: string, userIds: readonly string[], from: string, to: string): Promise<{ id: string; lastName: string | null; firstName: string | null }[]> {
  if (userIds.length === 0) return [];
  return withOrg(orgId, (tx) => tx.select({ id: users.id, lastName: users.lastName, firstName: users.firstName }).from(employeeProfiles)
    .innerJoin(users, eq(users.id, employeeProfiles.userId))
    .where(and(
      eq(employeeProfiles.organizationId, orgId),
      inArray(employeeProfiles.userId, [...userIds]),
      or(
        exists(tx.select({ x: sql`1` }).from(annualLeaveRequests).where(and(
          eq(annualLeaveRequests.employeeId, employeeProfiles.id), eq(annualLeaveRequests.status, "approved"),
          lte(annualLeaveRequests.startDate, to), gte(annualLeaveRequests.endDate, from)))),
        exists(tx.select({ x: sql`1` }).from(employeeLeaves).where(and(
          eq(employeeLeaves.profileId, employeeProfiles.id), lte(employeeLeaves.startDate, to),
          sql`COALESCE(${employeeLeaves.actualEndDate}, ${employeeLeaves.expectedEndDate}, '9999-12-31'::date) >= ${from}::date`))),
      ),
    )));
}
