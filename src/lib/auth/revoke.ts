// Session revocation (Q-23): deactivation, role change and admin password reset sign the user out
// everywhere. Rows live in Better-Auth's `sessions` table; a session still served from the 5-minute
// cookie cache is additionally blocked by isAccountActive() for deactivations.
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";

type Tx = Pick<typeof db, "delete" | "select">;

/** Delete every session of the given users. */
export async function revokeUserSessions(userIds: string[], tx: Tx = db): Promise<void> {
  if (userIds.length === 0) return;
  await tx.delete(sessions).where(inArray(sessions.userId, userIds));
}

/** Delete every session of every user in the organization (organization deactivated, Q-22). */
export async function revokeOrgSessions(organizationId: string, tx: Tx = db): Promise<void> {
  const members = tx.select({ id: users.id }).from(users).where(eq(users.organizationId, organizationId));
  await tx.delete(sessions).where(inArray(sessions.userId, members));
}
