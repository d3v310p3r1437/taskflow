import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema/users";

/**
 * The organization a user belongs to (users is not under RLS — D-44 (б)), or null for an unknown id.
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
