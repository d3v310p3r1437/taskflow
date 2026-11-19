// Server-only query helpers (NOT a "use server" module, SEC-001).
import { and, eq, ne } from "drizzle-orm";
import { users } from "@/db/schema/users";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { PROFILE_STATUS } from "@/lib/hr/headcount";

/**
 * Q-13 filter for a query that INNER JOINs `employee_profiles` on `users`
 * (users without a profile drop out by the join):
 * - "total":  is_active ∧ status ≠ archive (on_leave counts)
 * - "active": is_active ∧ status = active (performance denominators)
 */
export function headcountWhere(mode: "total" | "active") {
  return and(
    eq(users.isActive, true),
    mode === "total"
      ? ne(employeeProfiles.profileStatus, PROFILE_STATUS.archive)
      : eq(employeeProfiles.profileStatus, PROFILE_STATUS.active),
  );
}
