/**
 * 360° review удирдах scope — OKR resolveOkrScope хэв маягийг ЯГ дага.
 *
 * Энэ модуль "use server" БИШ (server action биш) — helper-үүд RPC endpoint болохгүй.
 * review-cycles.ts (мутаци) ба review-report.ts (тайлан) хоёулаа эндээс дуудна —
 * scope-ийн дүрэм нэг эх сурвалжтай, drift байхгүй.
 */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { userOrgUnits } from "@/db/schema/users";
import { isSuperAdmin, getMyPermissions, getUnitScopeIds } from "@/lib/rbac";

// Super-admin-ийг ЯЛГААТАЙ isSuperAdmin()-ээр шалгана (implicit зан үйлд НАЙДАХГҮЙ).
//   hasManage=true → бүх нэгж (super-admin эсвэл review:manage); unitScope=null.
//   hasUnit=true    → зөвхөн unitScope доторх нэгжийн ажилтан (review:manage:unit); fail-closed.
//   аль нь ч биш   → эрхгүй (unitScope=хоосон Set).
export type ReviewScope = {
  superAdmin: boolean;
  hasManage:  boolean;
  hasUnit:    boolean;
  unitScope:  Set<string> | null;
};

export async function resolveReviewScope(userId: string, orgId: string): Promise<ReviewScope> {
  if (await isSuperAdmin(userId)) return { superAdmin: true, hasManage: true, hasUnit: false, unitScope: null };
  const perms = await getMyPermissions();
  if (perms.includes("review:manage")) return { superAdmin: false, hasManage: true, hasUnit: false, unitScope: null };
  if (perms.includes("review:manage:unit")) {
    const unitScope = new Set(await getUnitScopeIds(userId, orgId));
    return { superAdmin: false, hasManage: false, hasUnit: true, unitScope };
  }
  return { superAdmin: false, hasManage: false, hasUnit: false, unitScope: new Set() };
}

export const isReviewManager = (s: ReviewScope) => s.superAdmin || s.hasManage || s.hasUnit;

// Өгсөн userId-уудаас scope-д багтахуудыг үлдээнэ.
//   hasManage → бүгд. :unit менежер → PRIMARY unit нь unitScope-д багтах ажилтан.
//   PRIMARY unit-гүй ажилтан ХАСАГДАНА (fail-closed, танай тогтсон хэв маяг).
export async function filterUsersInScope(userIds: string[], scope: ReviewScope): Promise<string[]> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return [];
  if (scope.hasManage) return ids;
  if (!scope.unitScope || scope.unitScope.size === 0) return [];

  const rows = await db
    .select({ userId: userOrgUnits.userId, unitId: userOrgUnits.orgUnitId })
    .from(userOrgUnits)
    .where(and(inArray(userOrgUnits.userId, ids), eq(userOrgUnits.isPrimary, true)))
    .orderBy(userOrgUnits.orgUnitId);
  const primaryByUser = new Map<string, string>();
  for (const r of rows) if (!primaryByUser.has(r.userId)) primaryByUser.set(r.userId, r.unitId);

  return ids.filter((id) => {
    const pu = primaryByUser.get(id);
    return pu != null && scope.unitScope!.has(pu);
  });
}

// Тухайн subject (ажилтан) scope-д багтах эсэх.
export async function isSubjectInScope(subjectUserId: string, scope: ReviewScope): Promise<boolean> {
  if (scope.hasManage) return true;
  const inScope = await filterUsersInScope([subjectUserId], scope);
  return inScope.length > 0;
}
