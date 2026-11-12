// Server-only query helpers (NOT a "use server" module, SEC-001).
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { userOrgUnits } from "@/db/schema";
import { getUnitScopeIds } from "@/lib/rbac";

/**
 * HR-002: true when `targetUserId`'s PRIMARY unit lies inside the actor's unit scope (own units +
 * descendants) — the same rule the scoped lists use (getEmployees, getOrgChildrenData).
 * Used to gate single-record reads under a `:unit` permission.
 */
export async function isUserInUnitScope(
  actorUserId: string,
  orgId: string,
  targetUserId: string | null | undefined,
): Promise<boolean> {
  if (!targetUserId) return false;
  const scopeIds = await getUnitScopeIds(actorUserId, orgId);
  if (scopeIds.length === 0) return false;
  const [row] = await db
    .select({ id: userOrgUnits.id })
    .from(userOrgUnits)
    .where(and(
      eq(userOrgUnits.userId, targetUserId),
      // Q-31: any membership (primary or additional) in the manager's unit tree counts.
      inArray(userOrgUnits.orgUnitId, scopeIds),
    ))
    .limit(1);
  return !!row;
}
