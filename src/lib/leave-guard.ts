import { cache } from "react";
import { and, eq, isNull, or } from "drizzle-orm";
import { withOrg } from "@/db/with-org";
import { users } from "@/db/schema/users";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { getUserOrgId } from "@/lib/rbac/user-org";

// Management-level keys from the permission catalog (src/lib/rbac/catalog.ts; checked by its test).
const MANAGEMENT_PERMS = [
  "hr:read", "hr:write", "hr:read:unit",
  "organizations:update", "organizations:list",
  "users:list", "roles:list", "positions:list",
  "meeting:manage", "meeting:evaluate",
  "tasks:assign",
  "leave:manage", "leave:manage:unit",
  "evaluation-config:update",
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
  const orgId = await getUserOrgId(userId);
  if (!orgId) return null;
  const [row] = await withOrg(orgId, (tx) => tx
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
    .limit(1));
  return row?.profileStatus ?? null;
});
