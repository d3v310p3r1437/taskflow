/**
 * Server-only: OKR автомат KR-уудын ОДООГИЙН утгыг KPI метрик registry-ээс
 * бодит цагаар (мөчлөгийн хугацаанд) тооцно. DB-д хадгалахгүй — эх сурвалж нь тооцоо.
 *
 * Гол зарчим:
 *   • KPI Үе 2-ийн buildUsersMetricResolver-ийг ДАХИН АШИГЛАНА (N+1 гарахгүй —
 *     query тоо = хэрэгтэй эх сурвалж ≤5, хэрэглэгчийн тооноос хамаарахгүй).
 *   • Objective-ийн level-ээр нэгтгэнэ:
 *       user → ownerUserId-ийн утга
 *       unit → тухайн нэгж + удам дахь идэвхтэй ажилтнуудын нэгтгэл
 *       org  → бүх идэвхтэй ажилтны нэгтгэл
 *   • Метрикийн нэгжээр: percent → дундаж, count → нийлбэр.
 *   • Утга байхгүй (бүгд null) → null ("—", 0 биш).
 */
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { userOrgUnits } from "@/db/schema/users";
import { orgUnits } from "@/db/schema/organizations";
import { and, eq, inArray } from "drizzle-orm";
import { buildUsersMetricResolver } from "@/lib/kpi/metrics";
import { getAutoMetricDef, isAutoMetric, type AutoMetric } from "@/lib/kpi/metric-defs";

type ObjLite = {
  id: string;
  level: string;
  ownerUnitId: string | null;
  ownerUserId: string | null;
};

type KrLite = {
  id: string;
  objectiveId: string;
  source: string;
  autoMetric: string | null;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Автомат KR бүрийн одоогийн утгыг тооцно. Гар KR-ууд Map-д ОРОХГҮЙ.
 * Тодорхойгүй/хүчингүй метрик эсвэл утгагүй → null.
 */
export async function resolveAutoKrValues(
  orgId: string,
  objectives: ObjLite[],
  keyResults: KrLite[],
  periodStart: string,
  periodEnd: string,
): Promise<Map<string, number | null>> {
  const result = new Map<string, number | null>();

  const autoKrs = keyResults.filter(
    (k) => k.source === "auto" && k.autoMetric && isAutoMetric(k.autoMetric),
  );
  if (autoKrs.length === 0) return result;

  const objById = new Map(objectives.map((o) => [o.id, o]));

  // Автомат KR-т хэрэгтэй objective-ууд ямар түвшинд байгаа вэ
  const usedObjectives = new Set<string>();
  for (const kr of autoKrs) if (objById.has(kr.objectiveId)) usedObjectives.add(kr.objectiveId);
  const usedLevels = new Set<string>();
  for (const oid of usedObjectives) usedLevels.add(objById.get(oid)!.level);

  // ── Идэвхтэй ажилтнууд + primary нэгж (unit/org түвшин хэрэгтэй үед) ──
  const allActiveUsers: string[] = [];
  const primaryUnitByUser = new Map<string, string | null>();
  if (usedLevels.has("unit") || usedLevels.has("org")) {
    const rows = await withOrg(orgId, (tx) => tx
      .select({
        userId:      employeeProfiles.userId,
        primaryUnit: userOrgUnits.orgUnitId,
      })
      .from(employeeProfiles)
      .leftJoin(
        userOrgUnits,
        and(eq(userOrgUnits.userId, employeeProfiles.userId), eq(userOrgUnits.isPrimary, true)),
      )
      .where(and(eq(employeeProfiles.organizationId, orgId), eq(employeeProfiles.profileStatus, "active")))
      .orderBy(userOrgUnits.orgUnitId)); // first-wins primary (compute.ts-тэй parity)
    for (const r of rows) {
      if (primaryUnitByUser.has(r.userId)) continue;
      primaryUnitByUser.set(r.userId, r.primaryUnit ?? null);
      allActiveUsers.push(r.userId);
    }
  }

  // ── Нэгжийн удам (unit түвшин хэрэгтэй үед) ──
  let childMap = new Map<string, string[]>();
  if (usedLevels.has("unit")) {
    const units = await db
      .select({ id: orgUnits.id, parentId: orgUnits.parentId })
      .from(orgUnits)
      .where(eq(orgUnits.organizationId, orgId));
    childMap = new Map<string, string[]>();
    for (const u of units) {
      if (u.parentId) {
        if (!childMap.has(u.parentId)) childMap.set(u.parentId, []);
        childMap.get(u.parentId)!.push(u.id);
      }
    }
  }

  const descendantCache = new Map<string, Set<string>>();
  function unitWithDescendants(rootId: string): Set<string> {
    const cached = descendantCache.get(rootId);
    if (cached) return cached;
    const visited = new Set<string>();
    const queue = [rootId];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (visited.has(id)) continue;
      visited.add(id);
      for (const child of childMap.get(id) ?? []) queue.push(child);
    }
    descendantCache.set(rootId, visited);
    return visited;
  }

  // ── Objective бүрийн гишүүн ажилтнууд ──
  const membersByObjective = new Map<string, string[]>();
  for (const oid of usedObjectives) {
    const obj = objById.get(oid)!;
    let members: string[];
    if (obj.level === "user") {
      members = obj.ownerUserId ? [obj.ownerUserId] : [];
    } else if (obj.level === "unit") {
      if (!obj.ownerUnitId) {
        members = [];
      } else {
        const scope = unitWithDescendants(obj.ownerUnitId);
        members = allActiveUsers.filter((u) => {
          const pu = primaryUnitByUser.get(u);
          return pu != null && scope.has(pu);
        });
      }
    } else {
      members = allActiveUsers; // org
    }
    membersByObjective.set(oid, members);
  }

  // ── Union userIds + хэрэгтэй метрикүүд ──
  const unionSet = new Set<string>();
  for (const members of membersByObjective.values()) for (const u of members) unionSet.add(u);
  const unionUsers = [...unionSet];
  if (unionUsers.length === 0) {
    for (const kr of autoKrs) result.set(kr.id, null);
    return result;
  }

  const neededMetrics = new Set<AutoMetric>();
  for (const kr of autoKrs) if (isAutoMetric(kr.autoMetric!)) neededMetrics.add(kr.autoMetric as AutoMetric);

  // ── employeeId map (attendance метрикт хэрэгтэй) ──
  const employeeIdByUser = new Map<string, string | null>();
  const profRows = await withOrg(orgId, (tx) => tx
    .select({ userId: employeeProfiles.userId, employeeId: employeeProfiles.id })
    .from(employeeProfiles)
    .where(and(eq(employeeProfiles.organizationId, orgId), inArray(employeeProfiles.userId, unionUsers))));
  for (const r of profRows) if (!employeeIdByUser.has(r.userId)) employeeIdByUser.set(r.userId, r.employeeId);

  // ── Batch resolver (KPI Үе 2 дахин ашиглана) ──
  const resolve = await buildUsersMetricResolver(
    { orgId, userIds: unionUsers, employeeIdByUser, periodStart, periodEnd },
    neededMetrics,
  );

  // ── KR бүрийн утга — level-ээр нэгтгэл ──
  for (const kr of autoKrs) {
    const metric = kr.autoMetric as AutoMetric;
    const def = getAutoMetricDef(metric);
    const members = membersByObjective.get(kr.objectiveId) ?? [];
    const vals = members
      .map((u) => resolve(u, metric))
      .filter((v): v is number => v != null);
    if (vals.length === 0 || !def) {
      result.set(kr.id, null);
      continue;
    }
    // percent → дундаж, count → нийлбэр (метрикийн нэгжээс)
    const agg = def.unit === "count"
      ? vals.reduce((s, v) => s + v, 0)
      : round1(vals.reduce((s, v) => s + v, 0) / vals.length);
    result.set(kr.id, agg);
  }

  return result;
}
