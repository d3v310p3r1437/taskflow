import { and, eq, gt } from "drizzle-orm";
import { dbSystem } from "@/db";
import { sessions, users, organizations } from "@/db/schema";
import { isSuperAdmin } from "@/lib/rbac";

export { STREAM_SESSION_CHECK_MS, startStreamSessionWatch } from "./watch";

/**
 * Is this Better-Auth session still usable for an open stream? One indexed query (sessions.token is
 * unique): the row still exists (not revoked / signed out) and is unexpired, the user is active with
 * no pending temporary password, and the organization is active (a super-admin keeps access).
 * Deliberately not the request-cached `isAccountActive`: timers run inside the request's async
 * context, so a `cache()`d answer would never change for the life of the stream.
 */
export async function isStreamSessionValid(sessionToken: string, userId: string): Promise<boolean> {
  // dbSystem: matches on sessions.token, which the app role cannot read (D-45 column grants).
  const [row] = await dbSystem
    .select({
      userActive:         users.isActive,
      mustChangePassword: users.mustChangePassword,
      orgActive:          organizations.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .leftJoin(organizations, eq(users.organizationId, organizations.id))
    .where(and(eq(sessions.token, sessionToken), eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row || !row.userActive || row.mustChangePassword) return false;
  if (row.orgActive === false) return isSuperAdmin(userId);
  return true;
}
