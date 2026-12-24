/** Whom a policy applies to — pure. One function for the employee's own list and for the report. */
export type TargetFact = {
  targetType: string; orgUnitId: string | null; positionId: string | null; includeSubunits: boolean;
  /** UB day the target was added. */
  createdOn: string;
};
export type PersonFact = {
  createdOn: string;
  assignments: readonly { unitId: string; positionId: string | null; since: string }[];
};
export type UnitParents = ReadonlyMap<string, string | null>;

/** The unit itself and everything above it (a broken cyclic tree ends the walk). */
export function unitChain(unitId: string, parents: UnitParents): Set<string> {
  const out = new Set<string>();
  for (let id: string | null | undefined = unitId; id && !out.has(id); id = parents.get(id)) out.add(id);
  return out;
}

const later = (...days: string[]) => days.sort().at(-1)!;

/** The day the policy started to apply to this person, or null when it does not. */
export function appliesSince(targets: readonly TargetFact[], p: PersonFact, parents: UnitParents): string | null {
  const days: string[] = [];
  for (const t of targets) {
    if (t.targetType === "all") { days.push(later(t.createdOn, p.createdOn)); continue; }
    for (const a of p.assignments) {
      const hit = t.targetType === "position"
        ? a.positionId !== null && a.positionId === t.positionId
        : a.unitId === t.orgUnitId || (t.includeSubunits && unitChain(a.unitId, parents).has(t.orgUnitId!));
      if (hit) days.push(later(t.createdOn, p.createdOn, a.since));
    }
  }
  return days.sort()[0] ?? null;
}
