/** Pure computation helpers for fulfillment percentages. No server-only imports. */

export type FulfillmentMapEntry = { percentage: string; status: string };

function computeEffectivePct(
  itemId: string,
  allItems: { id: string; parentId: string | null; weight: string }[],
  fulfillmentMap: Map<string, FulfillmentMapEntry>,
  usesWeighting: boolean,
  forApprovedOnly: boolean
): number {
  const own = fulfillmentMap.get(itemId);
  if (own) {
    const eligible = forApprovedOnly
      ? own.status === "approved"
      : own.status === "approved" || own.status === "submitted";
    if (eligible) return parseFloat(own.percentage);
  }

  const children = allItems.filter((i) => i.parentId === itemId);
  if (children.length === 0) return 0;

  if (usesWeighting) {
    const childWeightSum = children.reduce(
      (acc, c) => acc + parseFloat(c.weight ?? "0"),
      0
    );
    if (childWeightSum === 0) {
      const pcts = children.map((c) =>
        computeEffectivePct(c.id, allItems, fulfillmentMap, usesWeighting, forApprovedOnly)
      );
      return pcts.reduce((a, b) => a + b, 0) / pcts.length;
    }
    return children.reduce((acc, c) => {
      const pct = computeEffectivePct(
        c.id, allItems, fulfillmentMap, usesWeighting, forApprovedOnly
      );
      return acc + (parseFloat(c.weight) / childWeightSum) * pct;
    }, 0);
  }

  const pcts = children.map((c) =>
    computeEffectivePct(c.id, allItems, fulfillmentMap, usesWeighting, forApprovedOnly)
  );
  return pcts.reduce((a, b) => a + b, 0) / pcts.length;
}

/** Compute plan-level completion from items + fulfillment map. */
export function computePlanCompletion(
  allItems: { id: string; parentId: string | null; weight: string }[],
  fulfillmentMap: Map<string, FulfillmentMapEntry>,
  usesWeighting: boolean
): { officialPct: number; preliminaryPct: number } {
  const rootItems = allItems.filter((i) => !i.parentId);
  if (rootItems.length === 0) return { officialPct: 0, preliminaryPct: 0 };

  const calc = (forApprovedOnly: boolean) => {
    if (usesWeighting) {
      const rootWeightSum = rootItems.reduce(
        (acc, r) => acc + parseFloat(r.weight ?? "0"),
        0
      );
      if (rootWeightSum === 0) {
        const pcts = rootItems.map((r) =>
          computeEffectivePct(r.id, allItems, fulfillmentMap, true, forApprovedOnly)
        );
        return pcts.reduce((a, b) => a + b, 0) / pcts.length;
      }
      return rootItems.reduce((acc, r) => {
        const pct = computeEffectivePct(
          r.id, allItems, fulfillmentMap, true, forApprovedOnly
        );
        return acc + (parseFloat(r.weight) / rootWeightSum) * pct;
      }, 0);
    }
    const pcts = rootItems.map((r) =>
      computeEffectivePct(r.id, allItems, fulfillmentMap, false, forApprovedOnly)
    );
    return pcts.reduce((a, b) => a + b, 0) / pcts.length;
  };

  return {
    officialPct: Math.min(100, Math.max(0, calc(true))),
    preliminaryPct: Math.min(100, Math.max(0, calc(false))),
  };
}
