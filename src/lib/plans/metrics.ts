import { db } from "@/db";
import { sql } from "drizzle-orm";
import { planFulfillmentPct } from "@/lib/evaluations/composite";

export type PlanFulfillmentStats = {
  /** Leaf items of active/closed plans overlapping the period where the user is owner or collaborator. */
  itemCount: number;
  /** Of those, items with a report approved by the end of the period (the others count as 0%). */
  reportedCount: number;
  /** Plan average (each item capped at 100%; weighted plans use the items' tree weights); null = no items. */
  avgPct: number | null;
};

/**
 * RM-01b: the plan-fulfilment part of the composite score. Per item the latest report approved by the
 * end of the evaluation period counts (capped at 100%); assigned items without one count as 0%.
 * A weighted plan (uses_weighting) weighs each leaf by the product of the weights on its path
 * (siblings sum to 100); plans are then averaged with equal weight.
 */
export async function getPlanFulfillmentStats(orgId: string, userId: string, periodStart: string, periodEnd: string): Promise<PlanFulfillmentStats> {
  const rows = await db.execute(sql`
    WITH RECURSIVE tree AS (
      SELECT i.id, i.plan_id, (i.weight / 100.0)::numeric AS eff
      FROM plan_items i JOIN plans p ON p.id = i.plan_id
      WHERE i.organization_id = ${orgId} AND p.organization_id = ${orgId} AND i.parent_id IS NULL
        AND p.status IN ('active', 'closed')
        AND p.start_date <= ${periodEnd}::date AND p.end_date >= ${periodStart}::date
      UNION ALL
      SELECT c.id, c.plan_id, t.eff * c.weight / 100.0
      FROM plan_items c JOIN tree t ON c.parent_id = t.id
    )
    SELECT t.plan_id, p.uses_weighting, t.eff,
      (SELECT f.percentage FROM fulfillments f
       WHERE f.plan_item_id = t.id AND f.status = 'approved' AND f.reviewed_at::date <= ${periodEnd}::date
       ORDER BY f.reviewed_at DESC LIMIT 1) AS pct
    FROM tree t
    JOIN plan_items i ON i.id = t.id
    JOIN plans p ON p.id = t.plan_id
    WHERE NOT EXISTS (SELECT 1 FROM plan_items c WHERE c.parent_id = t.id)
      AND (i.owner_id = ${userId}
           OR EXISTS (SELECT 1 FROM plan_item_collaborators pc WHERE pc.plan_item_id = t.id AND pc.user_id = ${userId}))
  `);
  const list = (rows as unknown as { plan_id: string; uses_weighting: boolean; eff: string | null; pct: string | null }[]);
  return {
    itemCount: list.length,
    reportedCount: list.filter((r) => r.pct != null).length,
    avgPct: planFulfillmentPct(list.map((r) => ({
      planId: r.plan_id,
      weight: r.uses_weighting ? Number(r.eff ?? 0) : null,
      pct: r.pct == null ? 0 : Number(r.pct),
    }))),
  };
}
