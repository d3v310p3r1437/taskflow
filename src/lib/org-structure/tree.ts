/** Нэгжийн модны цэвэр тооцоо (DB/session-гүй). */

export type UnitNode = { id: string; parentId: string | null };

/** Үндэс нэгжүүд + бүх удам нэгжийн ID (үндэс орно). BFS, visited set — цикл хамгаална. */
export function collectUnitTreeIds(units: UnitNode[], rootIds: string[]): string[] {
  const childMap = new Map<string, string[]>();
  for (const u of units) {
    if (u.parentId) {
      if (!childMap.has(u.parentId)) childMap.set(u.parentId, []);
      childMap.get(u.parentId)!.push(u.id);
    }
  }

  const result = new Set<string>();
  const queue = [...rootIds];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (result.has(id)) continue;
    result.add(id);
    for (const child of childMap.get(id) ?? []) queue.push(child);
  }
  return [...result];
}

/** Нэгжийн бүх удам нэгжийн ID (үндэс ОРОХГҮЙ). Flat жагсаалтаас санах ойд. */
export function collectDescendantIds(units: UnitNode[], rootId: string): string[] {
  const ids: string[] = [];
  const queue = [rootId];
  while (queue.length) {
    const current = queue.shift()!;
    const children = units.filter((u) => u.parentId === current);
    for (const child of children) {
      ids.push(child.id);
      queue.push(child.id);
    }
  }
  return ids;
}

/** updateOrgUnit: нэгж өөрийгөө эцэг болгох оролдлого. Мессеж буцаана, зөв бол null. */
export function checkParentSelf(unitId: string, parentId: string | null | undefined): string | null {
  return parentId === unitId ? "Нэгж өөрийгөө эцэг нэгж болгож болохгүй." : null;
}

/**
 * updateOrgUnit: удам нэгжийг эцэг болгох (цикл) оролдлого. Мессеж буцаана, зөв бол null.
 * `allUnits` нь тухайн байгууллагын бүх нэгж — жагсаалтад байхгүй эцэг (өөр org) татгалзана (ORG-003).
 */
export function checkParentCycle(
  unitId: string,
  parentId: string,
  allUnits: UnitNode[],
): string | null {
  if (!allUnits.some((u) => u.id === parentId)) return "Эцэг нэгж энэ байгууллагад харьяалагддаггүй.";
  return collectDescendantIds(allUnits, unitId).includes(parentId)
    ? "Удам нэгжийг эцэг нэгж болгож болохгүй."
    : null;
}
