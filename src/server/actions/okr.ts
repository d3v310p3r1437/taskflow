"use server";

import {
  checkCycleTransition, checkReopenCycle, checkObjectiveStatusChange, checkDeleteKeyResult,
  okrReportScope, leafProgressValues,
} from "@/lib/okr/rules";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, desc, sql, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  okrCycles, okrObjectives, okrKeyResults, okrCheckins,
  type OkrLevel, type OkrKrUnit, type OkrKrSource, type OkrObjectiveStatus, type OkrCycleStatus,
  OKR_LEVEL, OKR_LEVEL_RANK, OKR_LEVEL_LABELS,
} from "@/db/schema/okr";
import { users, userOrgUnits } from "@/db/schema/users";
import { orgUnits } from "@/db/schema/organizations";
import {
  requireSession, requirePermission, getSessionOrgId, getMyPermissions,
  isSuperAdmin, getUnitScopeIds, AuthError,
} from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { keyResultProgress, objectiveProgress } from "@/lib/okr/progress";
import { resolveAutoKrValues } from "@/lib/okr/auto-progress";
import { getAutoMetricDef } from "@/lib/kpi/metric-defs";
import { zodFieldErrors, type ActionResult } from "./types";
import {
  okrCycleSchema, okrObjectiveSchema, okrObjectiveUpdateSchema, okrObjectiveStatusSchema,
  okrKeyResultSchema, okrKeyResultEditSchema, okrCheckinSchema, okrReopenCycleSchema,
} from "@/lib/validators/okr";
import { expectTransitioned, staleAsResult } from "@/lib/state-guard";
import { requireModule } from "@/lib/modules/state";

// ── Types ─────────────────────────────────────────────────────
export type OkrKrNode = {
  id:           string;
  title:        string;
  unit:         OkrKrUnit;
  source:       OkrKrSource;
  autoMetric:   string | null;
  autoLabel:    string | null; // автомат метрикийн нэр (UI-д)
  startValue:   number;
  targetValue:  number;
  currentValue: number;
  hasValue:     boolean;       // авто KR-ийн тооцоо null бол false → "—"
  sortOrder:    number;
  progress:     number | null;
  checkinCount: number;
};

export type OkrObjectiveNode = {
  id:                string;
  cycleId:           string;
  level:             OkrLevel;
  ownerUnitId:       string | null;
  ownerUnitName:     string | null;
  ownerUserId:       string | null;
  ownerName:         string | null;
  ownerAvatarUrl:    string | null;
  parentObjectiveId: string | null;
  title:             string;
  description:       string | null;
  status:            OkrObjectiveStatus;
  sortOrder:         number;
  keyResults:        OkrKrNode[];
  children:          OkrObjectiveNode[];
  progress:          number | null;
  canManage:         boolean;
};

export type AlignmentOption = {
  id:    string;
  title: string;
  level: OkrLevel;
  label: string; // "Байгууллага" / нэгжийн нэр / хүний нэр
};

export type OkrTreeData = {
  cycle: {
    id: string; title: string; periodType: string; periodStart: string;
    periodEnd: string; status: OkrCycleStatus;
  };
  roots: OkrObjectiveNode[];
};

export type MyOkrData = {
  myObjectives:    OkrObjectiveNode[];
  unitObjectives:  OkrObjectiveNode[]; // миний primary нэгжийн level=unit зорилго (харах + эрхтэй бол засах)
  orgObjectives:   OkrObjectiveNode[]; // байгууллагын level=org зорилго (зөвхөн контекст, харах)
  primaryUnitName: string | null;
  alignment:       AlignmentOption[]; // холбож болох дээд зорилгууд (unit/org, active)
};

// ── Тайлан (3 түвшин) ──────────────────────────────────────────
export type OkrReportData = {
  scope: "org" | "unit" | "self";
  cycle: { id: string; title: string; periodStart: string; periodEnd: string; status: OkrCycleStatus };
  totalObjectives: number;  // цуцлагдаагүй зорилго
  achievedCount:   number;
  avgProgress:     number | null;
  riskyCount:      number;  // идэвхтэй бөгөөд ахиц < 40%
  byLevel:      { level: OkrLevel; label: string; count: number; avgProgress: number | null }[];
  byUnit:       { unitId: string; unitName: string; count: number; avgProgress: number | null }[];
  byUser:       { userId: string; userName: string; count: number; avgProgress: number | null }[];
  distribution: { bucket: string; count: number }[]; // 0–25 / 26–50 / 51–75 / 76–100
};

// ── Дотоод helper: OKR удирдах scope ───────────────────────────
// Super-admin-ийг ЯЛГААТАЙ isSuperAdmin()-ээр шалгана (requireAnyPermission-ийн
// implicit зан үйлд НАЙДАХГҮЙ — "broad-absent" сул талаас зайлсхийнэ).
//   hasManage=true → бүх нэгж (super-admin эсвэл okr:manage); unitScope=null.
//   hasManage=false → зөвхөн unitScope доторх нэгжийн зорилго (okr:manage:unit); fail-closed.
export type OkrScope = { superAdmin: boolean; hasManage: boolean; unitScope: Set<string> | null };

async function resolveOkrScope(userId: string, orgId: string): Promise<OkrScope> {
  if (await isSuperAdmin(userId)) return { superAdmin: true, hasManage: true, unitScope: null };
  const perms = await getMyPermissions();
  if (perms.includes("okr:manage")) return { superAdmin: false, hasManage: true, unitScope: null };
  if (perms.includes("okr:manage:unit")) {
    const unitScope = new Set(await getUnitScopeIds(userId, orgId));
    return { superAdmin: false, hasManage: false, unitScope };
  }
  return { superAdmin: false, hasManage: false, unitScope: new Set() };
}

// ── Дотоод helper: эрх ─────────────────────────────────────────
function canManageObjective(
  obj: { level: string; ownerUnitId?: string | null; ownerUserId: string | null },
  userId: string,
  scope: OkrScope,
): boolean {
  if (obj.level === "user") {
    // OKR-004: an orphaned personal objective (owner deleted → NULL) is manageable by okr:manage
    if (obj.ownerUserId === null) return scope.hasManage;
    return obj.ownerUserId === userId;
  }
  if (scope.hasManage) return true;                       // super-admin эсвэл okr:manage
  if (obj.level === "unit" && obj.ownerUnitId && scope.unitScope) {
    return scope.unitScope.has(obj.ownerUnitId);          // :unit менежер — өөрийн нэгж + удам
  }
  return false;                                           // org түвшин — зөвхөн hasManage
}

// ── Дотоод helper: объектуудыг мод болгон угсрах (N+1-гүй) ──────
async function loadTree(
  orgId: string,
  cycleId: string,
  userId: string,
  scope: OkrScope,
  periodStart: string,
  periodEnd: string,
): Promise<OkrObjectiveNode[]> {
  const objs = await db
    .select()
    .from(okrObjectives)
    .where(and(eq(okrObjectives.organizationId, orgId), eq(okrObjectives.cycleId, cycleId)))
    .orderBy(okrObjectives.sortOrder);

  if (objs.length === 0) return [];
  const objIds = objs.map((o) => o.id);

  const krs = await db
    .select()
    .from(okrKeyResults)
    .where(and(eq(okrKeyResults.organizationId, orgId), inArray(okrKeyResults.objectiveId, objIds)))
    .orderBy(okrKeyResults.sortOrder);

  // Автомат KR-уудын одоогийн утгыг мөчлөгийн хугацаанд batch тооцно (N+1-гүй)
  const autoValues = await resolveAutoKrValues(orgId, objs, krs, periodStart, periodEnd);

  const krIds = krs.map((k) => k.id);
  const checkinCounts = krIds.length
    ? await db
        .select({ krId: okrCheckins.keyResultId, cnt: sql<number>`count(*)::int` })
        .from(okrCheckins)
        .where(and(eq(okrCheckins.organizationId, orgId), inArray(okrCheckins.keyResultId, krIds)))
        .groupBy(okrCheckins.keyResultId)
    : [];
  const countByKr = new Map(checkinCounts.map((c) => [c.krId, c.cnt]));

  // Эзэмшигчийн нэр/аватар
  const userIds = [...new Set(objs.filter((o) => o.ownerUserId).map((o) => o.ownerUserId!))];
  const unitIds = [...new Set(objs.filter((o) => o.ownerUnitId).map((o) => o.ownerUnitId!))];
  const [userRows, unitRows] = await Promise.all([
    userIds.length
      ? db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName, avatarUrl: users.avatarUrl })
          .from(users).where(and(inArray(users.id, userIds), eq(users.organizationId, orgId)))
      : Promise.resolve([] as { id: string; lastName: string; firstName: string; avatarUrl: string | null }[]),
    unitIds.length
      ? db.select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits).where(and(inArray(orgUnits.id, unitIds), eq(orgUnits.organizationId, orgId)))
      : Promise.resolve([] as { id: string; name: string }[]),
  ]);
  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const unitMap = new Map(unitRows.map((u) => [u.id, u.name]));

  // KR-уудыг objective-оор бүлэглэх
  const krByObj = new Map<string, OkrKrNode[]>();
  for (const k of krs) {
    const isAuto = k.source === "auto";
    // Авто KR — тооцоолсон утга (мөчлөгийн хугацаанд); гар KR — DB-ийн currentValue.
    const computed = isAuto ? autoValues.get(k.id) ?? null : Number(k.currentValue);
    const hasValue = computed != null;
    const currentValue = computed ?? Number(k.startValue);
    const node: OkrKrNode = {
      id:           k.id,
      title:        k.title,
      unit:         k.unit as OkrKrUnit,
      source:       k.source as OkrKrSource,
      autoMetric:   k.autoMetric,
      autoLabel:    isAuto && k.autoMetric ? getAutoMetricDef(k.autoMetric)?.label ?? null : null,
      startValue:   Number(k.startValue),
      targetValue:  Number(k.targetValue),
      currentValue,
      hasValue,
      sortOrder:    k.sortOrder,
      progress:     hasValue
        ? keyResultProgress({ unit: k.unit, startValue: k.startValue, targetValue: k.targetValue, currentValue })
        : null,
      checkinCount: countByKr.get(k.id) ?? 0,
    };
    if (!krByObj.has(k.objectiveId)) krByObj.set(k.objectiveId, []);
    krByObj.get(k.objectiveId)!.push(node);
  }

  // Objective node-ууд
  const byId = new Map<string, OkrObjectiveNode>();
  for (const o of objs) {
    const owner = o.ownerUserId ? userMap.get(o.ownerUserId) : undefined;
    byId.set(o.id, {
      id:                o.id,
      cycleId:           o.cycleId,
      level:             o.level as OkrLevel,
      ownerUnitId:       o.ownerUnitId,
      ownerUnitName:     o.ownerUnitId ? unitMap.get(o.ownerUnitId) ?? null : null,
      ownerUserId:       o.ownerUserId,
      ownerName:         owner ? `${owner.lastName} ${owner.firstName}`.trim() : null,
      ownerAvatarUrl:    owner?.avatarUrl ?? null,
      parentObjectiveId: o.parentObjectiveId,
      title:             o.title,
      description:       o.description,
      status:            o.status as OkrObjectiveStatus,
      sortOrder:         o.sortOrder,
      keyResults:        krByObj.get(o.id) ?? [],
      children:          [],
      progress:          null,
      canManage:         canManageObjective(o, userId, scope),
    });
  }

  // Мод угсрах
  const roots: OkrObjectiveNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentObjectiveId ? byId.get(node.parentObjectiveId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const sortNodes = (a: OkrObjectiveNode, b: OkrObjectiveNode) =>
    OKR_LEVEL_RANK[a.level] - OKR_LEVEL_RANK[b.level] ||
    a.sortOrder - b.sortOrder ||
    a.title.localeCompare(b.title, "mn");

  const finalize = (node: OkrObjectiveNode) => {
    node.children.sort(sortNodes);
    node.children.forEach(finalize);
    node.progress = objectiveProgress(node);
  };
  roots.sort(sortNodes);
  roots.forEach(finalize);

  return roots;
}

// ── Нэгжийн сонголт (manage form) ──────────────────────────────
// hasManage → бүх нэгж; :unit менежер → зөвхөн өөрийн scope дахь нэгж; бусад → [].
export async function getOkrUnitOptions(): Promise<{ id: string; name: string }[]> {
  await requireModule("okr");
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const scope = await resolveOkrScope(session.user.id, orgId);

  const base = db
    .select({ id: orgUnits.id, name: orgUnits.name })
    .from(orgUnits);

  if (scope.hasManage) {
    return base
      .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
      .orderBy(orgUnits.orderIndex, orgUnits.name);
  }
  if (scope.unitScope && scope.unitScope.size > 0) {
    return base
      .where(and(
        eq(orgUnits.organizationId, orgId),
        eq(orgUnits.isActive, true),
        inArray(orgUnits.id, [...scope.unitScope]),
      ))
      .orderBy(orgUnits.orderIndex, orgUnits.name);
  }
  return [];
}

// ── Мөчлөг: жагсаалт (бүх ажилтан) ─────────────────────────────
export async function getOkrCycles(): Promise<ActionResult<{
  id: string; title: string; periodType: string; periodStart: string; periodEnd: string; status: OkrCycleStatus;
}[]>> {
  try {
    await requireModule("okr");
    await requireSession();
    const orgId = await getSessionOrgId();
    const rows = await db
      .select({
        id: okrCycles.id, title: okrCycles.title, periodType: okrCycles.periodType,
        periodStart: okrCycles.periodStart, periodEnd: okrCycles.periodEnd, status: okrCycles.status,
      })
      .from(okrCycles)
      .where(eq(okrCycles.organizationId, orgId))
      .orderBy(desc(okrCycles.periodStart), desc(okrCycles.createdAt));
    return { ok: true, data: rows.map((r) => ({ ...r, status: r.status as OkrCycleStatus })) };
  } catch {
    return { ok: false, error: "Мөчлөгийн жагсаалт авахад алдаа гарлаа." };
  }
}

// ── Мод (бүх ажилтан) ──────────────────────────────────────────
export async function getOkrTree(cycleId: string): Promise<ActionResult<OkrTreeData>> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const [cycle] = await db
      .select()
      .from(okrCycles)
      .where(and(eq(okrCycles.id, cycleId), eq(okrCycles.organizationId, orgId)))
      .limit(1);
    if (!cycle) return { ok: false, error: "Мөчлөг олдсонгүй." };

    const roots = await loadTree(orgId, cycleId, session.user.id, scope, cycle.periodStart, cycle.periodEnd);
    return {
      ok: true,
      data: {
        cycle: {
          id: cycle.id, title: cycle.title, periodType: cycle.periodType,
          periodStart: cycle.periodStart, periodEnd: cycle.periodEnd,
          status: cycle.status as OkrCycleStatus,
        },
        roots,
      },
    };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "OKR мод авахад алдаа гарлаа." };
  }
}

// ── Миний OKR ──────────────────────────────────────────────────
export async function getMyOkr(cycleId: string): Promise<ActionResult<MyOkrData>> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const [cycle] = await db
      .select({ id: okrCycles.id, periodStart: okrCycles.periodStart, periodEnd: okrCycles.periodEnd })
      .from(okrCycles)
      .where(and(eq(okrCycles.id, cycleId), eq(okrCycles.organizationId, orgId)))
      .limit(1);
    if (!cycle) return { ok: false, error: "Мөчлөг олдсонгүй." };

    const roots = await loadTree(orgId, cycleId, session.user.id, scope, cycle.periodStart, cycle.periodEnd);

    // Миний PRIMARY нэгж (нэгжийн секцэд шаардлагатай) — нэг л жижиг query
    const [primary] = await db
      .select({ unitId: userOrgUnits.orgUnitId })
      .from(userOrgUnits)
      .where(and(eq(userOrgUnits.userId, session.user.id), eq(userOrgUnits.isPrimary, true)))
      .limit(1);
    const primaryUnitId = primary?.unitId ?? null;

    // Модны бүх зангилааг flat болгож, түвшин тус бүрээр ялгах (N+1-гүй — нэг ачааллаас)
    const flat: OkrObjectiveNode[] = [];
    const walk = (n: OkrObjectiveNode) => { flat.push(n); n.children.forEach(walk); };
    roots.forEach(walk);

    const byOrder = (a: OkrObjectiveNode, b: OkrObjectiveNode) =>
      a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, "mn");

    const myObjectives = flat
      .filter((n) => n.level === "user" && n.ownerUserId === session.user.id)
      .sort(byOrder);

    // Нэгжийн секц — children хасна (хамт олны хувийн зорилго харуулахгүй); progress аль хэдийн бодогдсон
    const unitObjectives = primaryUnitId
      ? flat
          .filter((n) => n.level === "unit" && n.ownerUnitId === primaryUnitId)
          .sort(byOrder)
          .map((n) => ({ ...n, children: [] }))
      : [];
    const primaryUnitName = unitObjectives[0]?.ownerUnitName ?? null;

    // Байгууллагын секц — зөвхөн контекст: children хасна, засах боломжгүй (canManage=false)
    const orgObjectives = flat
      .filter((n) => n.level === "org")
      .sort(byOrder)
      .map((n) => ({ ...n, children: [], canManage: false }));

    const alignment: AlignmentOption[] = flat
      .filter((n) => n.level !== "user" && n.status === "active")
      .map((n) => ({
        id: n.id, title: n.title, level: n.level,
        label: n.level === "org" ? "Байгууллага" : (n.ownerUnitName ?? "Нэгж"),
      }));

    return { ok: true, data: { myObjectives, unitObjectives, orgObjectives, primaryUnitName, alignment } };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Миний OKR авахад алдаа гарлаа." };
  }
}

// ── KR-ийн checkin түүх ────────────────────────────────────────
export async function getKeyResultCheckins(keyResultId: string): Promise<ActionResult<{
  id: string; value: number; note: string | null; createdAt: string; createdByName: string | null;
}[]>> {
  try {
    await requireModule("okr");
    await requireSession();
    const orgId = await getSessionOrgId();

    // KR энэ org-д байгаа эсэх
    const [kr] = await db
      .select({ id: okrKeyResults.id })
      .from(okrKeyResults)
      .where(and(eq(okrKeyResults.id, keyResultId), eq(okrKeyResults.organizationId, orgId)))
      .limit(1);
    if (!kr) return { ok: false, error: "Гол үр дүн олдсонгүй." };

    const rows = await db
      .select({
        id: okrCheckins.id, value: okrCheckins.value, note: okrCheckins.note,
        createdAt: okrCheckins.createdAt,
        lastName: users.lastName, firstName: users.firstName,
      })
      .from(okrCheckins)
      .leftJoin(users, and(eq(okrCheckins.createdBy, users.id), eq(users.organizationId, orgId)))
      .where(and(eq(okrCheckins.organizationId, orgId), eq(okrCheckins.keyResultId, keyResultId)))
      .orderBy(desc(okrCheckins.createdAt));

    return {
      ok: true,
      data: rows.map((r) => ({
        id: r.id, value: Number(r.value), note: r.note,
        createdAt: r.createdAt.toISOString(),
        createdByName: r.lastName != null ? `${r.lastName} ${r.firstName}`.trim() : null,
      })),
    };
  } catch {
    return { ok: false, error: "Түүх авахад алдаа гарлаа." };
  }
}

// ── Мөчлөг: үүсгэх / төлөв ─────────────────────────────────────
export async function createOkrCycle(raw: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("okr:manage");
    const orgId   = await getSessionOrgId();

    const parsed = okrCycleSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { title, periodType, periodStart, periodEnd } = parsed.data;

    const [row] = await db
      .insert(okrCycles)
      .values({ organizationId: orgId, title, periodType, periodStart, periodEnd, status: "draft", createdBy: session.user.id })
      .returning({ id: okrCycles.id });

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.cycle.created", targetType: "okr_cycle", targetId: row.id,
      summary: `OKR мөчлөг "${title}" үүсгэлээ`, metadata: { periodType },
    });

    revalidatePath("/okr");
    revalidatePath("/okr/manage");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Мөчлөг үүсгэхэд алдаа гарлаа." };
  }
}

async function countOtherActiveCycles(tx: Pick<typeof db, "select">, orgId: string, exceptId: string): Promise<number> {
  const [r] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(okrCycles)
    .where(and(eq(okrCycles.organizationId, orgId), eq(okrCycles.status, "active"), ne(okrCycles.id, exceptId)));
  return r?.n ?? 0;
}

/**
 * OKR-001 / Q-49: guarded transition (draft → active → closed), one active cycle per organization.
 * The org-wide advisory lock serializes concurrent activations (two drafts activated at once).
 */
async function setCycleStatus(id: string, status: OkrCycleStatus, actionLabel: string, reason?: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("okr:manage");
    const orgId   = await getSessionOrgId();

    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('okr-cycle-active:' || ${orgId}))`);
      const [cur] = await tx
        .select({ status: okrCycles.status, title: okrCycles.title })
        .from(okrCycles)
        .where(and(eq(okrCycles.id, id), eq(okrCycles.organizationId, orgId)))
        .for("update");
      if (!cur) return { ok: false as const, error: "Мөчлөг олдсонгүй." };
      const others = status === "active" ? await countOtherActiveCycles(tx, orgId, id) : 0;
      const check = reason !== undefined
        ? checkReopenCycle(cur.status, others)
        : checkCycleTransition(cur.status, status, others);
      if (!check.ok) return check;
      await tx.update(okrCycles).set({ status, updatedAt: new Date() })
        .where(and(eq(okrCycles.id, id), eq(okrCycles.status, cur.status)));
      return { ok: true as const, title: cur.title, from: cur.status };
    });
    if (!outcome.ok) return { ok: false, error: outcome.error };
    const row = { title: outcome.title };

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: reason !== undefined ? "okr.cycle.reopened" : `okr.cycle.${status}`, targetType: "okr_cycle", targetId: id,
      summary: `OKR мөчлөг "${row.title}" ${actionLabel}`, metadata: { status, from: outcome.from, ...(reason !== undefined ? { reason } : {}) },
    });

    revalidatePath("/okr");
    revalidatePath("/okr/manage");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Мөчлөгийн төлөв өөрчлөхөд алдаа гарлаа." };
  }
}

export async function activateOkrCycle(id: string): Promise<ActionResult> {
  return setCycleStatus(id, "active", "идэвхжүүлэв");
}
export async function closeOkrCycle(id: string): Promise<ActionResult> {
  return setCycleStatus(id, "closed", "хаав");
}
/** OKR-001: reopen a closed cycle (okr:manage, reason in audit). */
export async function reopenOkrCycle(id: string, raw: unknown): Promise<ActionResult> {
  const parsed = okrReopenCycleSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Дахин нээх шалтгаан оруулна уу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  return setCycleStatus(id, "active", "дахин нээв", parsed.data.reason);
}

// ── Дотоод: parent align баталгаажуулах (cycle guard + түвшин) ──
async function validateParent(
  childLevel: OkrLevel,
  parentId: string,
  cycleId: string,
  orgId: string,
  childId?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [parent] = await db
    .select({ id: okrObjectives.id, level: okrObjectives.level, cycleId: okrObjectives.cycleId })
    .from(okrObjectives)
    .where(and(eq(okrObjectives.id, parentId), eq(okrObjectives.organizationId, orgId)))
    .limit(1);
  if (!parent) return { ok: false, error: "Холбох дээд зорилго олдсонгүй." };
  if (parent.cycleId !== cycleId) return { ok: false, error: "Дээд зорилго өөр мөчлөгт байна." };
  if (childId && parent.id === childId) return { ok: false, error: "Зорилгыг өөртэй нь холбож болохгүй." };

  // Түвшин зөрчихгүй — parent-ийн rank нь child-аас БАГА байх ёстой
  if (OKR_LEVEL_RANK[parent.level as OkrLevel] >= OKR_LEVEL_RANK[childLevel]) {
    return { ok: false, error: "Зөвхөн өөрөөс дээд түвшний зорилготой холбоно." };
  }

  // Удам мөшгих (cycle guard) — child-ийн удам parent болвол татгалзана
  if (childId) {
    const chain = await db
      .select({ id: okrObjectives.id, parentObjectiveId: okrObjectives.parentObjectiveId })
      .from(okrObjectives)
      .where(and(eq(okrObjectives.organizationId, orgId), eq(okrObjectives.cycleId, cycleId)));
    const parentOf = new Map(chain.map((c) => [c.id, c.parentObjectiveId]));
    let cursor: string | null = parentId;
    const seen = new Set<string>();
    while (cursor) {
      if (cursor === childId) return { ok: false, error: "Тойрог холбоо үүсгэж болохгүй." };
      if (seen.has(cursor)) break;
      seen.add(cursor);
      cursor = parentOf.get(cursor) ?? null;
    }
  }

  return { ok: true };
}

// ── Зорилго: үүсгэх ────────────────────────────────────────────
export async function createObjective(raw: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const parsed = okrObjectiveSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const d = parsed.data;

    // Мөчлөг энэ org-д, хаагдаагүй эсэх
    const [cycle] = await db
      .select({ id: okrCycles.id, status: okrCycles.status })
      .from(okrCycles)
      .where(and(eq(okrCycles.id, d.cycleId), eq(okrCycles.organizationId, orgId)))
      .limit(1);
    if (!cycle) return { ok: false, error: "Мөчлөг олдсонгүй." };
    if (cycle.status === "closed") return { ok: false, error: "Хаагдсан мөчлөгт зорилго нэмэх боломжгүй." };

    // Түвшин бүрийн эрх + эзэмшигч
    let ownerUnitId: string | null = null;
    let ownerUserId: string | null = null;

    if (d.level === "user") {
      ownerUserId = session.user.id; // ажилтан зөвхөн өөрийн
    } else if (d.level === "unit") {
      if (!d.ownerUnitId) return { ok: false, error: "Нэгж сонгоно уу.", fieldErrors: { ownerUnitId: "Нэгж сонгоно уу." } };
      // hasManage → аль ч нэгж; :unit менежер → зөвхөн scope доторх нэгж (fail-closed)
      const inScope = scope.hasManage || (!!scope.unitScope && scope.unitScope.has(d.ownerUnitId));
      if (!inScope) return { ok: false, error: "Энэ нэгжийн зорилго үүсгэх эрх байхгүй.", fieldErrors: { ownerUnitId: "Нэгж буруу." } };
      const [unit] = await db
        .select({ id: orgUnits.id })
        .from(orgUnits)
        .where(and(eq(orgUnits.id, d.ownerUnitId), eq(orgUnits.organizationId, orgId)))
        .limit(1);
      if (!unit) return { ok: false, error: "Сонгосон нэгж олдсонгүй.", fieldErrors: { ownerUnitId: "Нэгж буруу." } };
      ownerUnitId = d.ownerUnitId;
    } else {
      // org — зөвхөн hasManage (нэгжийн менежер байгууллагын зорилго үүсгэхгүй)
      if (!scope.hasManage) return { ok: false, error: "Байгууллагын зорилго үүсгэх эрх байхгүй." };
    }

    // Align (parent) — сонголтоор
    const parentId = d.parentObjectiveId || null;
    if (parentId) {
      const v = await validateParent(d.level, parentId, d.cycleId, orgId);
      if (!v.ok) return { ok: false, error: v.error, fieldErrors: { parentObjectiveId: v.error } };
    }

    const [row] = await db
      .insert(okrObjectives)
      .values({
        cycleId: d.cycleId, organizationId: orgId, level: d.level,
        ownerUnitId, ownerUserId, parentObjectiveId: parentId,
        title: d.title, description: d.description || null, sortOrder: d.sortOrder, status: "active",
        createdBy: session.user.id,
      })
      .returning({ id: okrObjectives.id });

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.objective.created", targetType: "okr_objective", targetId: row.id,
      summary: `OKR зорилго "${d.title}" үүсгэлээ`, metadata: { level: d.level },
    });

    revalidatePath("/okr");
    revalidatePath("/okr/my");
    revalidatePath("/okr/manage");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Зорилго үүсгэхэд алдаа гарлаа." };
  }
}

const CLOSED_CYCLE_ERR = "Хаагдсан мөчлөгт өөрчлөлт хийх боломжгүй.";

// ── Дотоод: зорилго ачаалж эрх + мөчлөгийн төлөв шалгах ─────────
async function loadOwnedObjective(id: string, orgId: string, userId: string, scope: OkrScope) {
  const [row] = await db
    .select({ obj: okrObjectives, cycleStatus: okrCycles.status })
    .from(okrObjectives)
    .innerJoin(okrCycles, eq(okrObjectives.cycleId, okrCycles.id))
    .where(and(eq(okrObjectives.id, id), eq(okrObjectives.organizationId, orgId)))
    .limit(1);
  if (!row) return { ok: false as const, error: "Зорилго олдсонгүй." };
  if (!canManageObjective(row.obj, userId, scope)) return { ok: false as const, error: "Энэ зорилгыг засах эрх байхгүй." };
  return { ok: true as const, obj: row.obj, cycleStatus: row.cycleStatus };
}

// ── Зорилго: засах ─────────────────────────────────────────────
export async function updateObjective(id: string, raw: unknown): Promise<ActionResult> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const parsed = okrObjectiveUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const loaded = await loadOwnedObjective(id, orgId, session.user.id, scope);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };

    await db
      .update(okrObjectives)
      .set({ title: parsed.data.title, description: parsed.data.description || null, sortOrder: parsed.data.sortOrder, updatedAt: new Date() })
      .where(and(eq(okrObjectives.id, id), eq(okrObjectives.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.objective.updated", targetType: "okr_objective", targetId: id,
      summary: `OKR зорилго "${parsed.data.title}" засварлав`, metadata: {},
    });

    revalidatePath("/okr");
    revalidatePath("/okr/my");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Зорилго засахад алдаа гарлаа." };
  }
}

// ── Зорилго: төлөв (achieved/cancelled/active) ─────────────────
export async function setObjectiveStatus(id: string, raw: unknown): Promise<ActionResult> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const parsed = okrObjectiveStatusSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Төлөв буруу." };

    const loaded = await loadOwnedObjective(id, orgId, session.user.id, scope);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };
    const statusCheck = checkObjectiveStatusChange(loaded.obj.status, parsed.data.status);
    if (!statusCheck.ok) return statusCheck;

    // OKR-002: change only the state that was read (a concurrent change wins)
    const changed = await staleAsResult(async () => expectTransitioned(await db
      .update(okrObjectives)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(and(eq(okrObjectives.id, id), eq(okrObjectives.organizationId, orgId), eq(okrObjectives.status, loaded.obj.status)))
      .returning({ id: okrObjectives.id })));
    if (!changed.ok) return changed;

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.objective.status", targetType: "okr_objective", targetId: id,
      summary: `OKR зорилго "${loaded.obj.title}" төлөв → ${parsed.data.status}`, metadata: { status: parsed.data.status, from: loaded.obj.status },
    });

    revalidatePath("/okr");
    revalidatePath("/okr/my");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Төлөв өөрчлөхөд алдаа гарлаа." };
  }
}

// ── Зорилго: parent (align) солих ──────────────────────────────
export async function setObjectiveParent(id: string, parentId: string | null): Promise<ActionResult> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const loaded = await loadOwnedObjective(id, orgId, session.user.id, scope);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };

    if (parentId) {
      const v = await validateParent(loaded.obj.level as OkrLevel, parentId, loaded.obj.cycleId, orgId, id);
      if (!v.ok) return { ok: false, error: v.error };
    }

    await db
      .update(okrObjectives)
      .set({ parentObjectiveId: parentId, updatedAt: new Date() })
      .where(and(eq(okrObjectives.id, id), eq(okrObjectives.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.objective.aligned", targetType: "okr_objective", targetId: id,
      summary: `OKR зорилго "${loaded.obj.title}" холболт өөрчлөв`, metadata: { parentId },
    });

    revalidatePath("/okr");
    revalidatePath("/okr/my");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Холболт өөрчлөхөд алдаа гарлаа." };
  }
}

// ── Зорилго: устгах (хосолсон — checkin/дэд O шалгах) ──────────
export async function deleteObjective(id: string): Promise<ActionResult> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const loaded = await loadOwnedObjective(id, orgId, session.user.id, scope);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };

    // OKR-002: checks and DELETE in one transaction. Locking the objective and its KRs (FOR UPDATE)
    // waits for an in-flight check-in insert (its FK takes KEY SHARE on the KR), so the count sees it.
    const blocked = await db.transaction(async (tx) => {
      await tx.select({ id: okrObjectives.id }).from(okrObjectives)
        .where(and(eq(okrObjectives.id, id), eq(okrObjectives.organizationId, orgId))).for("update");
      await tx.select({ id: okrKeyResults.id }).from(okrKeyResults)
        .where(and(eq(okrKeyResults.objectiveId, id), eq(okrKeyResults.organizationId, orgId))).for("update");

      // Дэд зорилготой бол устгахгүй
      const [childCount] = await tx
        .select({ cnt: sql<number>`count(*)::int` })
        .from(okrObjectives)
        .where(and(eq(okrObjectives.organizationId, orgId), eq(okrObjectives.parentObjectiveId, id)));
      if ((childCount?.cnt ?? 0) > 0) {
        return { ok: false as const, error: "Эхлээд дэд зорилгуудыг зөөх эсвэл устгана уу." };
      }

      // Ахицын түүхтэй бол HARD delete хориглоно — зөвхөн цуцлах
      const [checkinCount] = await tx
        .select({ cnt: sql<number>`count(*)::int` })
        .from(okrCheckins)
        .innerJoin(okrKeyResults, eq(okrCheckins.keyResultId, okrKeyResults.id))
        .where(and(eq(okrKeyResults.organizationId, orgId), eq(okrKeyResults.objectiveId, id)));
      if ((checkinCount?.cnt ?? 0) > 0) {
        return { ok: false as const, error: "Ахицын түүхтэй зорилгыг устгах боломжгүй. Цуцлах уу?", isWarning: true };
      }

      // Түүхгүй — HARD delete (KR-ууд cascade-аар устна)
      await tx.delete(okrObjectives).where(and(eq(okrObjectives.id, id), eq(okrObjectives.organizationId, orgId)));
      return null;
    });
    if (blocked) return blocked;

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.objective.deleted", targetType: "okr_objective", targetId: id,
      summary: `OKR зорилго "${loaded.obj.title}" устгав`, metadata: {},
    });

    revalidatePath("/okr");
    revalidatePath("/okr/my");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Зорилго устгахад алдаа гарлаа." };
  }
}

// ── Дотоод: KR ачаалж эрх шалгах (эзэн objective-оор) ──────────
async function loadOwnedKeyResult(krId: string, orgId: string, userId: string, scope: OkrScope) {
  const [kr] = await db
    .select({
      id: okrKeyResults.id, objectiveId: okrKeyResults.objectiveId, title: okrKeyResults.title,
      unit: okrKeyResults.unit, source: okrKeyResults.source, autoMetric: okrKeyResults.autoMetric,
      startValue: okrKeyResults.startValue, targetValue: okrKeyResults.targetValue,
    })
    .from(okrKeyResults)
    .where(and(eq(okrKeyResults.id, krId), eq(okrKeyResults.organizationId, orgId)))
    .limit(1);
  if (!kr) return { ok: false as const, error: "Гол үр дүн олдсонгүй." };

  const [row] = await db
    .select({
      level: okrObjectives.level, ownerUnitId: okrObjectives.ownerUnitId, ownerUserId: okrObjectives.ownerUserId,
      cycleId: okrObjectives.cycleId, cycleStatus: okrCycles.status,
    })
    .from(okrObjectives)
    .innerJoin(okrCycles, eq(okrObjectives.cycleId, okrCycles.id))
    .where(and(eq(okrObjectives.id, kr.objectiveId), eq(okrObjectives.organizationId, orgId)))
    .limit(1);
  if (!row) return { ok: false as const, error: "Зорилго олдсонгүй." };
  if (!canManageObjective(row, userId, scope)) return { ok: false as const, error: "Эрх байхгүй." };
  return { ok: true as const, kr, obj: row, cycleStatus: row.cycleStatus };
}

// ── Дотоод: KR-ийн unit/source/утгуудыг DB хэлбэрт хөрвүүлэх ────
// Авто: unit метрикээс (percent/count), currentValue placeholder (харуулах үед тооцоолно).
// Гар: binary бол start=0/target=1, currentValue жигдэлнэ.
type KrValues = { unit: string; source: OkrKrSource; autoMetric: string | null; startValue: string; targetValue: string; currentValue: string };
function buildKrValues(d: {
  unit: string; source: OkrKrSource; autoMetric?: string; startValue: number; targetValue: number; currentValue?: number;
}): KrValues {
  if (d.source === "auto") {
    const def = getAutoMetricDef(d.autoMetric!); // schema-аар баталгаажсан
    return {
      unit:         def?.unit ?? d.unit,
      source:       "auto",
      autoMetric:   def!.key,
      startValue:   String(d.startValue),
      targetValue:  String(d.targetValue),
      currentValue: String(d.startValue), // ашиглагдахгүй — тооцоолж харуулна
    };
  }
  const isBinary = d.unit === "binary";
  const startValue  = isBinary ? 0 : d.startValue;
  const targetValue = isBinary ? 1 : d.targetValue;
  const rawCurrent  = d.currentValue ?? startValue;
  const currentValue = isBinary ? (rawCurrent > 0 ? 1 : 0) : rawCurrent;
  return {
    unit:         d.unit,
    source:       "manual",
    autoMetric:   null,
    startValue:   String(startValue),
    targetValue:  String(targetValue),
    currentValue: String(currentValue),
  };
}

// ── KR: үүсгэх ─────────────────────────────────────────────────
export async function createKeyResult(raw: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const parsed = okrKeyResultSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const d = parsed.data;

    const [obj] = await db
      .select({ id: okrObjectives.id, level: okrObjectives.level, ownerUnitId: okrObjectives.ownerUnitId, ownerUserId: okrObjectives.ownerUserId, cycleId: okrObjectives.cycleId })
      .from(okrObjectives)
      .where(and(eq(okrObjectives.id, d.objectiveId), eq(okrObjectives.organizationId, orgId)))
      .limit(1);
    if (!obj) return { ok: false, error: "Зорилго олдсонгүй." };
    if (!canManageObjective(obj, session.user.id, scope)) return { ok: false, error: "Эрх байхгүй." };

    const [cycle] = await db
      .select({ status: okrCycles.status })
      .from(okrCycles)
      .where(and(eq(okrCycles.id, obj.cycleId), eq(okrCycles.organizationId, orgId)))
      .limit(1);
    if (cycle?.status === "closed") return { ok: false, error: "Хаагдсан мөчлөгт өөрчлөлт хийх боломжгүй." };

    const v = buildKrValues(d);

    const [row] = await db
      .insert(okrKeyResults)
      .values({
        objectiveId: d.objectiveId, organizationId: orgId, title: d.title,
        unit: v.unit, source: v.source, autoMetric: v.autoMetric,
        startValue: v.startValue, targetValue: v.targetValue, currentValue: v.currentValue,
        sortOrder: d.sortOrder,
      })
      .returning({ id: okrKeyResults.id });

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.kr.created", targetType: "okr_key_result", targetId: row.id,
      summary: `Гол үр дүн "${d.title}" нэмлээ`, metadata: { unit: v.unit, source: v.source },
    });

    revalidatePath("/okr");
    revalidatePath("/okr/my");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Гол үр дүн нэмэхэд алдаа гарлаа." };
  }
}

// ── KR: засах (талбар + source auto↔manual солих) ──────────────
export async function editKeyResult(krId: string, raw: unknown): Promise<ActionResult> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const parsed = okrKeyResultEditSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const d = parsed.data;

    const loaded = await loadOwnedKeyResult(krId, orgId, session.user.id, scope);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };

    const v = buildKrValues(d);

    // Гар→гар бөгөөд currentValue заагаагүй бол одоогийн утгыг хэвээр (checkin түүх тасрахгүй).
    // Бусад (source солих / binary / currentValue өгсөн) үед v.currentValue-аар жигдэлнэ.
    const keepCurrent = loaded.kr.source === "manual" && v.source === "manual" && d.currentValue === undefined;

    await db
      .update(okrKeyResults)
      .set({
        title: d.title, unit: v.unit, source: v.source, autoMetric: v.autoMetric,
        startValue: v.startValue, targetValue: v.targetValue,
        ...(keepCurrent ? {} : { currentValue: v.currentValue }),
        sortOrder: d.sortOrder, updatedAt: new Date(),
      })
      .where(and(eq(okrKeyResults.id, krId), eq(okrKeyResults.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.kr.updated", targetType: "okr_key_result", targetId: krId,
      summary: `Гол үр дүн "${d.title}" засварлав`, metadata: { unit: v.unit, source: v.source },
    });

    revalidatePath("/okr");
    revalidatePath("/okr/my");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Гол үр дүн засахад алдаа гарлаа." };
  }
}

// ── KR: ахиц шинэчлэх (checkin) ────────────────────────────────
export async function updateKeyResult(raw: unknown): Promise<ActionResult> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const parsed = okrCheckinSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { keyResultId, note } = parsed.data;

    const loaded = await loadOwnedKeyResult(keyResultId, orgId, session.user.id, scope);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };
    // Авто KR-ийн ахиц системээс тооцогдоно — гараар шинэчлэхийг сервер татгалзана.
    if (loaded.kr.source === "auto") {
      return { ok: false, error: "Автомат гол үр дүнг гараар шинэчлэх боломжгүй." };
    }

    // binary — 0/1 болгож жигдэлнэ
    const value = loaded.kr.unit === "binary" ? (parsed.data.value > 0 ? 1 : 0) : parsed.data.value;

    await db.transaction(async (tx) => {
      await tx
        .update(okrKeyResults)
        .set({ currentValue: String(value), updatedAt: new Date() })
        .where(and(eq(okrKeyResults.id, keyResultId), eq(okrKeyResults.organizationId, orgId)));
      await tx
        .insert(okrCheckins)
        .values({ keyResultId, organizationId: orgId, value: String(value), note: note || null, createdBy: session.user.id });
    });

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.kr.checkin", targetType: "okr_key_result", targetId: keyResultId,
      summary: `Гол үр дүн "${loaded.kr.title}" ахиц шинэчлэв`, metadata: { value },
    });

    revalidatePath("/okr");
    revalidatePath("/okr/my");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Ахиц шинэчлэхэд алдаа гарлаа." };
  }
}

// ── KR: устгах ─────────────────────────────────────────────────
export async function deleteKeyResult(krId: string): Promise<ActionResult> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const scope   = await resolveOkrScope(session.user.id, orgId);

    const loaded = await loadOwnedKeyResult(krId, orgId, session.user.id, scope);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };

    // OKR-002: a KR with check-in history is not deleted (CASCADE would erase the history and bypass
    // the objective's own "history → cancel instead" rule). Checked and deleted under the KR row lock.
    const blocked = await db.transaction(async (tx) => {
      await tx.select({ id: okrKeyResults.id }).from(okrKeyResults)
        .where(and(eq(okrKeyResults.id, krId), eq(okrKeyResults.organizationId, orgId))).for("update");
      const [c] = await tx.select({ n: sql<number>`count(*)::int` }).from(okrCheckins).where(eq(okrCheckins.keyResultId, krId));
      const check = checkDeleteKeyResult(c?.n ?? 0);
      if (!check.ok) return check;
      await tx.delete(okrKeyResults).where(and(eq(okrKeyResults.id, krId), eq(okrKeyResults.organizationId, orgId)));
      return null;
    });
    if (blocked) return blocked;

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.kr.deleted", targetType: "okr_key_result", targetId: krId,
      summary: `Гол үр дүн "${loaded.kr.title}" устгав`, metadata: {},
    });

    revalidatePath("/okr");
    revalidatePath("/okr/my");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Гол үр дүн устгахад алдаа гарлаа." };
  }
}

// ── Тайлан (3 түвшин, getKpiReport хэв маяг) ───────────────────
const RISK_THRESHOLD = 40; // ахиц энэ хувиас доош бол "эрсдэлтэй"

function avgOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((s, v) => s + v, 0) / values.length);
}

function emptyOkrReport(
  scope: OkrReportData["scope"],
  cycle: OkrReportData["cycle"],
): OkrReportData {
  return {
    scope, cycle, totalObjectives: 0, achievedCount: 0, avgProgress: null, riskyCount: 0,
    byLevel: OKR_LEVEL.map((level) => ({ level, label: OKR_LEVEL_LABELS[level], count: 0, avgProgress: null })),
    byUnit: [], byUser: [],
    distribution: ["0–25%", "26–50%", "51–75%", "76–100%"].map((bucket) => ({ bucket, count: 0 })),
  };
}

export async function getOkrReport(cycleId: string): Promise<ActionResult<OkrReportData>> {
  try {
    await requireModule("okr");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    // Хамрах хүрээ — super-admin-ийг ЯЛГААТАЙ isSuperAdmin()-ээр (implicit зан үйлд найдахгүй)
    const superAdmin = await isSuperAdmin(userId);
    const perms      = await getMyPermissions();
    // D-28: OKR's own permissions (okr:read / okr:manage, :unit) — no longer borrowed from hr:read
    const reportScope: OkrReportData["scope"] = okrReportScope(perms, superAdmin);
    const hasOrg     = reportScope === "org";
    const hasUnit    = reportScope === "unit";
    const unitScopeIds = hasUnit ? new Set(await getUnitScopeIds(userId, orgId)) : new Set<string>();

    const [cycle] = await db
      .select()
      .from(okrCycles)
      .where(and(eq(okrCycles.id, cycleId), eq(okrCycles.organizationId, orgId)))
      .limit(1);
    if (!cycle) return { ok: false, error: "Мөчлөг олдсонгүй." };
    const cycleInfo: OkrReportData["cycle"] = {
      id: cycle.id, title: cycle.title, periodStart: cycle.periodStart,
      periodEnd: cycle.periodEnd, status: cycle.status as OkrCycleStatus,
    };

    if (hasUnit && unitScopeIds.size === 0) return { ok: true, data: emptyOkrReport("unit", cycleInfo) };

    // Модыг ачаалж (авто KR тооцоо оруулж) бүх зангилааг flat болгоно.
    // NOTE: энд node.canManage үнэн гарч болзошгүй (okr:read → hasManage=true), гэвч тайлан
    // зөвхөн aggregate буцаадаг, tree node гадагш ГАРДАГГҮЙ тул аюулгүй. Хэрэв ирээдүйд
    // тайланд edit үйлдэл нэмбэл canManage-ыг дахин шалгах шаардлагатай.
    const scopeForTree: OkrScope = { superAdmin, hasManage: hasOrg, unitScope: hasUnit ? unitScopeIds : null };
    const roots = await loadTree(orgId, cycleId, userId, scopeForTree, cycle.periodStart, cycle.periodEnd);
    const flat: OkrObjectiveNode[] = [];
    const walk = (n: OkrObjectiveNode) => { flat.push(n); n.children.forEach(walk); };
    roots.forEach(walk);

    // Хамрах хүрээгээр шүүх
    let scoped: OkrObjectiveNode[];
    if (reportScope === "org") {
      scoped = flat;
    } else if (reportScope === "self") {
      scoped = flat.filter((n) => n.level === "user" && n.ownerUserId === userId);
    } else {
      // unit — нэгжийн зорилго (scope доторх) + тухайн нэгжийн ажилтнуудын зорилго
      const ownerIds = [...new Set(flat.filter((n) => n.level === "user" && n.ownerUserId).map((n) => n.ownerUserId!))];
      const primaryUnitByUser = new Map<string, string | null>();
      if (ownerIds.length > 0) {
        const rows = await db
          .select({ userId: userOrgUnits.userId, unitId: userOrgUnits.orgUnitId })
          .from(userOrgUnits)
          .where(and(inArray(userOrgUnits.userId, ownerIds), eq(userOrgUnits.isPrimary, true)))
          .orderBy(userOrgUnits.orgUnitId);
        for (const r of rows) if (!primaryUnitByUser.has(r.userId)) primaryUnitByUser.set(r.userId, r.unitId);
      }
      scoped = flat.filter((n) => {
        if (n.level === "unit") return n.ownerUnitId != null && unitScopeIds.has(n.ownerUnitId);
        if (n.level === "user") {
          const pu = n.ownerUserId ? primaryUnitByUser.get(n.ownerUserId) ?? null : null;
          return pu != null && unitScopeIds.has(pu);
        }
        return false; // org түвшин — нэгжийн менежерт харагдахгүй
      });
    }

    // Цуцлагдаагүй зорилгууд дээр л статистик
    const active = scoped.filter((n) => n.status !== "cancelled");
    // OKR-005: the overall average and distribution count each piece of work once — leaf objectives
    // only (a parent's progress is derived from its children). Per-level averages stay per level.
    // children limited to the in-scope, non-cancelled nodes (an out-of-scope child does not hide its parent)
    const activeIds = new Set(active.map((n) => n.id));
    const progressVals = leafProgressValues(active.map((n) => ({ ...n, children: n.children.filter((c) => activeIds.has(c.id)) })));

    const byLevel = OKR_LEVEL.map((level) => {
      const nodes = active.filter((n) => n.level === level);
      const pv = nodes.map((n) => n.progress).filter((p): p is number => p != null);
      return { level, label: OKR_LEVEL_LABELS[level], count: nodes.length, avgProgress: avgOrNull(pv) };
    });

    const unitMap = new Map<string, { name: string; progress: number[]; count: number }>();
    for (const n of active) {
      if (n.level !== "unit" || !n.ownerUnitId) continue;
      const e = unitMap.get(n.ownerUnitId) ?? { name: n.ownerUnitName ?? "Нэгж", progress: [], count: 0 };
      e.count++;
      if (n.progress != null) e.progress.push(n.progress);
      unitMap.set(n.ownerUnitId, e);
    }
    const byUnit = [...unitMap.entries()]
      .map(([unitId, e]) => ({ unitId, unitName: e.name, count: e.count, avgProgress: avgOrNull(e.progress) }))
      .sort((a, b) => (b.avgProgress ?? -1) - (a.avgProgress ?? -1));

    const userMap = new Map<string, { name: string; progress: number[]; count: number }>();
    for (const n of active) {
      if (n.level !== "user" || !n.ownerUserId) continue;
      const e = userMap.get(n.ownerUserId) ?? { name: n.ownerName ?? "Ажилтан", progress: [], count: 0 };
      e.count++;
      if (n.progress != null) e.progress.push(n.progress);
      userMap.set(n.ownerUserId, e);
    }
    const byUser = [...userMap.entries()]
      .map(([uid, e]) => ({ userId: uid, userName: e.name, count: e.count, avgProgress: avgOrNull(e.progress) }))
      .sort((a, b) => (b.avgProgress ?? -1) - (a.avgProgress ?? -1));

    const buckets = [
      { bucket: "0–25%", min: 0, max: 25 },
      { bucket: "26–50%", min: 26, max: 50 },
      { bucket: "51–75%", min: 51, max: 75 },
      { bucket: "76–100%", min: 76, max: 100 },
    ];
    const distribution = buckets.map((b) => ({
      bucket: b.bucket,
      count: progressVals.filter((p) => p >= b.min && p <= b.max).length,
    }));

    return {
      ok: true,
      data: {
        scope: reportScope,
        cycle: cycleInfo,
        totalObjectives: active.length,
        achievedCount: active.filter((n) => n.status === "achieved").length,
        avgProgress: avgOrNull(progressVals),
        riskyCount: active.filter((n) => n.status === "active" && n.progress != null && n.progress < RISK_THRESHOLD).length,
        byLevel, byUnit, byUser, distribution,
      },
    };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "OKR тайлан авахад алдаа гарлаа." };
  }
}
