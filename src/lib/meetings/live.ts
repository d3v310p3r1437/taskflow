import { sql } from "drizzle-orm";
import { meetingAssignmentTargets } from "@/db/schema/meetings";

/**
 * MEET-004 / Q-45: a meeting target counts only while its assignment and meeting are not soft-deleted.
 * For readers outside the meetings module (KPI metrics, departure handover) that query targets directly.
 */
export const liveMeetingTarget = sql`EXISTS (
  SELECT 1 FROM meeting_assignments ma
  JOIN meetings mt ON mt.id = ma.meeting_id
  WHERE ma.id = ${meetingAssignmentTargets.assignmentId}
    AND ma.deleted_at IS NULL
    AND mt.deleted_at IS NULL
)`;
