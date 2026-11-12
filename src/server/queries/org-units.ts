// Server-only query helpers. Deliberately NOT a "use server" module: exports here are
// plain functions callable from server code only, never registered as client actions (SEC-001).
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orgUnits } from "@/db/schema";
import { collectUnitTreeIds } from "@/lib/org-structure/tree";

/** Collect all descendant unit IDs (inclusive of roots) via one DB query + JS BFS. */
export async function collectDescendantUnitIds(
  orgId: string,
  rootIds: string[]
): Promise<string[]> {
  const allUnits = await db
    .select({ id: orgUnits.id, parentId: orgUnits.parentId })
    .from(orgUnits)
    .where(eq(orgUnits.organizationId, orgId));

  return collectUnitTreeIds(allUnits, rootIds);
}
