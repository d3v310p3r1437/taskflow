import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema/users";

/**
 * The organization a user belongs to, or null. Since RM-07 batch 3b users is under RLS and this reads
 * through the routed db: null also means "another organization's user" or "no org context".
 * null = unknown — callers must never treat it as allowed / not gated.
 * RLS needs it before any org-scoped query: lookups run inside `withOrg(<user's org>)`.
 * Separate module so `@/lib/leave-guard` can use it without importing `@/lib/rbac` (cycle).
 */
export const getUserOrgId = cache(async (userId: string): Promise<string | null> => {
  const [row] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.organizationId ?? null;
});
