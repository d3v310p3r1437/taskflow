import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { orgUnits, positions } from "@/db/schema";
import { policies } from "@/db/schema/policies";

export async function policyFormOptions(orgId: string) {
  const [units, pos, cats] = await Promise.all([
    db.select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits).where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true))).orderBy(asc(orgUnits.name)),
    db.select({ id: positions.id, name: positions.name }).from(positions).where(eq(positions.organizationId, orgId)).orderBy(asc(positions.name)),
    db.selectDistinct({ c: policies.category }).from(policies).where(and(eq(policies.organizationId, orgId), isNotNull(policies.category))),
  ]);
  return { units, positions: pos, categories: cats.map((r) => r.c!).sort() };
}
