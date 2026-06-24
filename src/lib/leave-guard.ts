import { cache } from "react";
import { and, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema/users";
import { employeeProfiles } from "@/db/schema/employee-profiles";

// Keys seeded by src/lib/default-roles.ts (org-admin role) plus module-level seeds
// (meeting:manage/evaluate, tasks:assign, leave:manage, plans:manage, evaluations:create,
// safety:manage:unit, briefing:report:unit). Keep in sync with those seed files.
const MANAGEMENT_PERMS = [
  "hr:read", "hr:write", "hr:read:unit",
  "organizations:update", "organizations:list",
  "users:list", "roles:list", "positions:list",
  "meeting:manage", "meeting:evaluate",
  "tasks:assign",
  "leave:manage", "leave:manage:unit",
  "plans:manage",
  "evaluations:create", "evaluation-config:update",
  "safety:manage", "safety:manage:unit",
  "briefing:report:unit",
] as const;

export function isManagementUser(permissions: string[]): boolean {
  return permissions.includes("*") || MANAGEMENT_PERMS.some((p) => permissions.includes(p));
}

/**
 * SQL fragment — include users without a profile OR with active status.
 * Requires a LEFT JOIN on employeeProfiles before use.
 */
export const activeProfileFilter = or(
  isNull(employeeProfiles.id),
  eq(employeeProfiles.profileStatus, "active"),
);

/**
 * Returns the profileStatus for a user, with org-isolation via JOIN.
 * React-cached — deduplicated across layouts within the same request.
 */
export const getProfileStatus = cache(async (userId: string): Promise<string | null> => {
  const [row] = await db
    .select({ profileStatus: employeeProfiles.profileStatus })
    .from(users)
    .leftJoin(
      employeeProfiles,
      and(
        eq(employeeProfiles.userId, users.id),
        eq(employeeProfiles.organizationId, users.organizationId),
      ),
    )
    .where(eq(users.id, userId))
    .limit(1);
  return row?.profileStatus ?? null;
});
