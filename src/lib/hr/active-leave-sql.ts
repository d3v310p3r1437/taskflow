/** HR-008: SQL for an employee's current long leave (server only; label helper in ./active-leave). */
import { sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

// Same FROM/WHERE/ORDER BY in both → type and end date always come from the same leave row.
// organization_id is matched too (defense in depth on top of the outer query's org filter).
const pick = (profileId: AnyPgColumn, orgId: AnyPgColumn, col: "leave_type" | "expected_end_date") => sql`(
  SELECT el.${sql.raw(col)} FROM employee_leaves el
  WHERE el.profile_id = ${profileId} AND el.organization_id = ${orgId} AND el.status = 'active'
  ORDER BY el.start_date DESC, el.id
  LIMIT 1
)`;

export function activeLeaveColumns(profileId: AnyPgColumn, orgId: AnyPgColumn): { activeLeaveType: SQL<string | null>; activeLeaveEnd: SQL<string | null> } {
  return {
    activeLeaveType: pick(profileId, orgId, "leave_type") as SQL<string | null>,
    activeLeaveEnd: sql<string | null>`${pick(profileId, orgId, "expected_end_date")}::text`,
  };
}
