// ANN-005 / Q-30: зарлалын аудиторийн НЭГ эх сурвалж — харагдац (жагсаалт, дэлгэрэнгүй, уншаагүй тоо),
// мэдэгдлийн хүлээн авагч, «Уншсан» тоо бүгд энэ helper-ээр тооцогдоно.
//   - "all"   → байгууллагын идэвхтэй хэрэглэгч;
//   - "units" → сонгосон нэгжийн гишүүн (Q-31: аль ч томилгоо); include_subunits=true бол доод нэгжүүд ч;
//   - "users" → нэрээр сонгосон.
// "use server" биш — server action болж ил гарахгүй.

import { cache } from "react";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { announcements, announcementTargets, users, userOrgUnits } from "@/db/schema";

export interface AnnouncementTargets {
  unitIds: string[];
  userIds: string[];
  includeSubunits: boolean;
}

function uuidArray(ids: readonly string[]): SQL {
  return sql`ARRAY[${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}]::uuid[]`;
}

/** Нэгжүүд + бүх доод нэгж (өөрөө орно). Мөчлөгтэй шатлалд UNION давталт зогсоно. */
export async function unitsWithDescendants(orgId: string, unitIds: readonly string[]): Promise<string[]> {
  if (unitIds.length === 0) return [];
  const rows = await db.execute(sql`
    WITH RECURSIVE d(id) AS (
      SELECT id FROM org_units WHERE organization_id = ${orgId} AND id = ANY(${uuidArray(unitIds)})
      UNION
      SELECT o.id FROM org_units o JOIN d ON o.parent_id = d.id WHERE o.organization_id = ${orgId}
    ) SELECT id FROM d`);
  return (rows as unknown as { id: string }[]).map((r) => r.id);
}

/** Нэгжүүд + бүх дээд нэгж (өөрөө орно). */
export async function unitsWithAncestors(orgId: string, unitIds: readonly string[]): Promise<string[]> {
  if (unitIds.length === 0) return [];
  const rows = await db.execute(sql`
    WITH RECURSIVE a(id, parent_id) AS (
      SELECT id, parent_id FROM org_units WHERE organization_id = ${orgId} AND id = ANY(${uuidArray(unitIds)})
      UNION
      SELECT o.id, o.parent_id FROM org_units o JOIN a ON o.id = a.parent_id WHERE o.organization_id = ${orgId}
    ) SELECT id FROM a`);
  return (rows as unknown as { id: string }[]).map((r) => r.id);
}

/** Нэг хүсэлтэд (layout + хуудас) нэг л удаа тооцно. */
const userUnitFacts = cache(async (userId: string, orgId: string) => {
  const mine = await myUnitIds(userId);
  return { mine, ancestors: await unitsWithAncestors(orgId, mine) };
});

/** Хэрэглэгчийн аль ч томилгоотой нэгжүүд (Q-31). */
async function myUnitIds(userId: string): Promise<string[]> {
  const rows = await db.select({ id: userOrgUnits.orgUnitId }).from(userOrgUnits).where(eq(userOrgUnits.userId, userId));
  return [...new Set(rows.map((r) => r.id))];
}

/**
 * `announcements` мөрийг тухайн хэрэглэгч харах эсэхийн SQL нөхцөл (жагсаалт/дэлгэрэнгүй/уншаагүй тоонд).
 * Хэрэглэгчийн нэгж ба дээд нэгжүүдийг урьдчилан тооцож, зарлал бүрт рекурсив query хийхгүй.
 */
export async function announcementVisibleTo(userId: string, orgId: string): Promise<SQL> {
  const { mine, ancestors } = await userUnitFacts(userId, orgId);
  const unitMatch = mine.length === 0 ? sql`false` : sql`(
    t.org_unit_id = ANY(${uuidArray(mine)})
    OR (t.include_subunits AND t.org_unit_id = ANY(${uuidArray(ancestors)}))
  )`;
  return sql`(
    ${announcements.audienceType} = 'all'
    OR (${announcements.audienceType} = 'units' AND EXISTS (
      SELECT 1 FROM announcement_targets t
      WHERE t.announcement_id = ${announcements.id} AND t.org_unit_id IS NOT NULL AND ${unitMatch}))
    OR (${announcements.audienceType} = 'users' AND EXISTS (
      SELECT 1 FROM announcement_targets t
      WHERE t.announcement_id = ${announcements.id} AND t.user_id = ${userId}))
  )`;
}

export async function loadAnnouncementTargets(announcementId: string): Promise<AnnouncementTargets> {
  const rows = await db
    .select({ unitId: announcementTargets.orgUnitId, userId: announcementTargets.userId, sub: announcementTargets.includeSubunits })
    .from(announcementTargets)
    .where(eq(announcementTargets.announcementId, announcementId));
  return {
    unitIds: rows.map((r) => r.unitId).filter((x): x is string => !!x),
    userIds: rows.map((r) => r.userId).filter((x): x is string => !!x),
    includeSubunits: rows.some((r) => r.sub),
  };
}

/** Аудиторийн идэвхтэй хэрэглэгчид (мэдэгдэл, «Уншсан»-ы хуваарь). */
export async function resolveAnnouncementRecipients(
  orgId: string,
  audienceType: string,
  t: AnnouncementTargets,
): Promise<string[]> {
  if (audienceType === "all") {
    const rows = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)));
    return rows.map((r) => r.id);
  }
  if (audienceType === "units") {
    const unitIds = t.includeSubunits ? await unitsWithDescendants(orgId, t.unitIds) : t.unitIds;
    if (unitIds.length === 0) return [];
    const rows = await db
      .selectDistinct({ id: userOrgUnits.userId })
      .from(userOrgUnits)
      .innerJoin(users, eq(users.id, userOrgUnits.userId))
      .where(and(inArray(userOrgUnits.orgUnitId, unitIds), eq(users.isActive, true), eq(users.organizationId, orgId)));
    return rows.map((r) => r.id);
  }
  if (audienceType === "users") {
    if (t.userIds.length === 0) return [];
    const rows = await db.select({ id: users.id }).from(users)
      .where(and(inArray(users.id, t.userIds), eq(users.organizationId, orgId), eq(users.isActive, true)));
    return rows.map((r) => r.id);
  }
  return [];
}

/**
 * D-29: `announcement:manage:unit` эрхтэй хүний хүрээнд тухайн аудитори багтах эсэх —
 * "all" хэзээ ч үгүй; нэгжүүд хүрээний нэгж байх; хүмүүс хүрээний нэгжид томилгоотой байх.
 * (include_subunits нь хүрээний нэгжийн доод нэгж тул хүрээнд багтана — scope нь удмыг агуулдаг.)
 */
export function audienceWithinScope(
  audienceType: string,
  t: AnnouncementTargets,
  scopeUnitIds: ReadonlySet<string>,
  scopeUserIds: ReadonlySet<string>,
): boolean {
  if (audienceType === "units") return t.unitIds.length > 0 && t.unitIds.every((id) => scopeUnitIds.has(id));
  if (audienceType === "users") return t.userIds.length > 0 && t.userIds.every((id) => scopeUserIds.has(id));
  return false;
}
