/** HR-008: SQL for an employee's current long leave (server only; label helper in ./active-leave). */
import { sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

// Same FROM/WHERE/ORDER BY in both → type and end date always come from the same leave row.
const pick = (profileId: AnyPgColumn, col: "leave_type" | "expected_end_date") => sql`(
  SELECT el.${sql.raw(col)} FROM employee_leaves el
  WHERE el.profile_id = ${profileId} AND el.status = 'active'
  ORDER BY el.start_date DESC, el.id
  LIMIT 1
)`;

export function activeLeaveColumns(profileId: AnyPgColumn): { activeLeaveType: SQL<string | null>; activeLeaveEnd: SQL<string | null> } {
  return {
    activeLeaveType: pick(profileId, "leave_type") as SQL<string | null>,
    activeLeaveEnd: sql<string | null>`${pick(profileId, "expected_end_date")}::text`,
  };
}
