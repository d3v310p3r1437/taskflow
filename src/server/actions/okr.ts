"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, desc, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  okrCycles, okrObjectives, okrKeyResults, okrCheckins,
  type OkrLevel, type OkrKrUnit, type OkrObjectiveStatus, type OkrCycleStatus,
  OKR_LEVEL_RANK,
} from "@/db/schema/okr";
import { users } from "@/db/schema/users";
import { orgUnits } from "@/db/schema/organizations";
import {
  requireSession, requirePermission, getSessionOrgId, getMyPermissions, AuthError,
} from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { keyResultProgress, objectiveProgress } from "@/lib/okr/progress";
import { zodFieldErrors, type ActionResult } from "./types";
import {
  okrCycleSchema, okrObjectiveSchema, okrObjectiveUpdateSchema, okrObjectiveStatusSchema,
  okrKeyResultSchema, okrCheckinSchema,
} from "@/lib/validators/okr";

// ── Types ─────────────────────────────────────────────────────
export type OkrKrNode = {
  id:           string;
  title:        string;
  unit:         OkrKrUnit;
  startValue:   number;
  targetValue:  number;
  currentValue: number;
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
  myObjectives: OkrObjectiveNode[];
  alignment:    AlignmentOption[]; // холбож болох дээд зорилгууд (unit/org, active)
};

// ── Дотоод helper: эрх ─────────────────────────────────────────
function canManageObjective(
  obj: { level: string; ownerUserId: string | null },
  userId: string,
  hasManage: boolean,
): boolean {
  if (obj.level === "user") return obj.ownerUserId === userId;
  return hasManage;
}

// ── Дотоод helper: объектуудыг мод болгон угсрах (N+1-гүй) ──────
async function loadTree(
  orgId: string,
  cycleId: string,
  userId: string,
  hasManage: boolean,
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
    const node: OkrKrNode = {
      id:           k.id,
      title:        k.title,
      unit:         k.unit as OkrKrUnit,
      startValue:   Number(k.startValue),
      targetValue:  Number(k.targetValue),
      currentValue: Number(k.currentValue),
      sortOrder:    k.sortOrder,
      progress:     keyResultProgress({ unit: k.unit, startValue: k.startValue, targetValue: k.targetValue, currentValue: k.currentValue }),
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
      canManage:         canManageObjective(o, userId, hasManage),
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
export async function getOkrUnitOptions(): Promise<{ id: string; name: string }[]> {
  const perms = await getMyPermissions();
  if (!(perms.includes("*") || perms.includes("okr:manage"))) return [];
  const orgId = await getSessionOrgId();
  return db
    .select({ id: orgUnits.id, name: orgUnits.name })
    .from(orgUnits)
    .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
    .orderBy(orgUnits.orderIndex, orgUnits.name);
}

// ── Мөчлөг: жагсаалт (бүх ажилтан) ─────────────────────────────
export async function getOkrCycles(): Promise<ActionResult<{
  id: string; title: string; periodType: string; periodStart: string; periodEnd: string; status: OkrCycleStatus;
}[]>> {
  try {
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
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const perms   = await getMyPermissions();
    const hasManage = perms.includes("*") || perms.includes("okr:manage");

    const [cycle] = await db
      .select()
      .from(okrCycles)
      .where(and(eq(okrCycles.id, cycleId), eq(okrCycles.organizationId, orgId)))
      .limit(1);
    if (!cycle) return { ok: false, error: "Мөчлөг олдсонгүй." };

    const roots = await loadTree(orgId, cycleId, session.user.id, hasManage);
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
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const perms   = await getMyPermissions();
    const hasManage = perms.includes("*") || perms.includes("okr:manage");

    const [cycle] = await db
      .select({ id: okrCycles.id })
      .from(okrCycles)
      .where(and(eq(okrCycles.id, cycleId), eq(okrCycles.organizationId, orgId)))
      .limit(1);
    if (!cycle) return { ok: false, error: "Мөчлөг олдсонгүй." };

    const roots = await loadTree(orgId, cycleId, session.user.id, hasManage);

    // Модны бүх зангилааг flat болгож, миний user-objective-уудыг ялгах
    const flat: OkrObjectiveNode[] = [];
    const walk = (n: OkrObjectiveNode) => { flat.push(n); n.children.forEach(walk); };
    roots.forEach(walk);

    const myObjectives = flat
      .filter((n) => n.level === "user" && n.ownerUserId === session.user.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, "mn"));

    const alignment: AlignmentOption[] = flat
      .filter((n) => n.level !== "user" && n.status === "active")
      .map((n) => ({
        id: n.id, title: n.title, level: n.level,
        label: n.level === "org" ? "Байгууллага" : (n.ownerUnitName ?? "Нэгж"),
      }));

    return { ok: true, data: { myObjectives, alignment } };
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

async function setCycleStatus(id: string, status: OkrCycleStatus, actionLabel: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("okr:manage");
    const orgId   = await getSessionOrgId();

    const [row] = await db
      .update(okrCycles)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(okrCycles.id, id), eq(okrCycles.organizationId, orgId)))
      .returning({ id: okrCycles.id, title: okrCycles.title });
    if (!row) return { ok: false, error: "Мөчлөг олдсонгүй." };

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: `okr.cycle.${status}`, targetType: "okr_cycle", targetId: id,
      summary: `OKR мөчлөг "${row.title}" ${actionLabel}`, metadata: { status },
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
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const perms   = await getMyPermissions();
    const hasManage = perms.includes("*") || perms.includes("okr:manage");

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
      if (!hasManage) return { ok: false, error: "Нэгжийн зорилго үүсгэх эрх байхгүй." };
      if (!d.ownerUnitId) return { ok: false, error: "Нэгж сонгоно уу.", fieldErrors: { ownerUnitId: "Нэгж сонгоно уу." } };
      const [unit] = await db
        .select({ id: orgUnits.id })
        .from(orgUnits)
        .where(and(eq(orgUnits.id, d.ownerUnitId), eq(orgUnits.organizationId, orgId)))
        .limit(1);
      if (!unit) return { ok: false, error: "Сонгосон нэгж олдсонгүй.", fieldErrors: { ownerUnitId: "Нэгж буруу." } };
      ownerUnitId = d.ownerUnitId;
    } else {
      // org
      if (!hasManage) return { ok: false, error: "Байгууллагын зорилго үүсгэх эрх байхгүй." };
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
async function loadOwnedObjective(id: string, orgId: string, userId: string, hasManage: boolean) {
  const [row] = await db
    .select({ obj: okrObjectives, cycleStatus: okrCycles.status })
    .from(okrObjectives)
    .innerJoin(okrCycles, eq(okrObjectives.cycleId, okrCycles.id))
    .where(and(eq(okrObjectives.id, id), eq(okrObjectives.organizationId, orgId)))
    .limit(1);
  if (!row) return { ok: false as const, error: "Зорилго олдсонгүй." };
  if (!canManageObjective(row.obj, userId, hasManage)) return { ok: false as const, error: "Энэ зорилгыг засах эрх байхгүй." };
  return { ok: true as const, obj: row.obj, cycleStatus: row.cycleStatus };
}

// ── Зорилго: засах ─────────────────────────────────────────────
export async function updateObjective(id: string, raw: unknown): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const perms   = await getMyPermissions();
    const hasManage = perms.includes("*") || perms.includes("okr:manage");

    const parsed = okrObjectiveUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const loaded = await loadOwnedObjective(id, orgId, session.user.id, hasManage);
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
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const perms   = await getMyPermissions();
    const hasManage = perms.includes("*") || perms.includes("okr:manage");

    const parsed = okrObjectiveStatusSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Төлөв буруу." };

    const loaded = await loadOwnedObjective(id, orgId, session.user.id, hasManage);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };

    await db
      .update(okrObjectives)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(and(eq(okrObjectives.id, id), eq(okrObjectives.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.objective.status", targetType: "okr_objective", targetId: id,
      summary: `OKR зорилго "${loaded.obj.title}" төлөв → ${parsed.data.status}`, metadata: { status: parsed.data.status },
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
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const perms   = await getMyPermissions();
    const hasManage = perms.includes("*") || perms.includes("okr:manage");

    const loaded = await loadOwnedObjective(id, orgId, session.user.id, hasManage);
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
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const perms   = await getMyPermissions();
    const hasManage = perms.includes("*") || perms.includes("okr:manage");

    const loaded = await loadOwnedObjective(id, orgId, session.user.id, hasManage);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };

    // Дэд зорилготой бол устгахгүй
    const [childCount] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(okrObjectives)
      .where(and(eq(okrObjectives.organizationId, orgId), eq(okrObjectives.parentObjectiveId, id)));
    if ((childCount?.cnt ?? 0) > 0) {
      return { ok: false, error: "Эхлээд дэд зорилгуудыг зөөх эсвэл устгана уу." };
    }

    // Ахицын түүхтэй бол HARD delete хориглоно — зөвхөн цуцлах
    const [checkinCount] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(okrCheckins)
      .innerJoin(okrKeyResults, eq(okrCheckins.keyResultId, okrKeyResults.id))
      .where(and(eq(okrKeyResults.organizationId, orgId), eq(okrKeyResults.objectiveId, id)));
    if ((checkinCount?.cnt ?? 0) > 0) {
      return { ok: false, error: "Ахицын түүхтэй зорилгыг устгах боломжгүй. Цуцлах уу?", isWarning: true };
    }

    // Түүхгүй — HARD delete (KR-ууд cascade-аар устна)
    await db.delete(okrObjectives).where(and(eq(okrObjectives.id, id), eq(okrObjectives.organizationId, orgId)));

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
async function loadOwnedKeyResult(krId: string, orgId: string, userId: string, hasManage: boolean) {
  const [kr] = await db
    .select({
      id: okrKeyResults.id, objectiveId: okrKeyResults.objectiveId, title: okrKeyResults.title,
      unit: okrKeyResults.unit, startValue: okrKeyResults.startValue, targetValue: okrKeyResults.targetValue,
    })
    .from(okrKeyResults)
    .where(and(eq(okrKeyResults.id, krId), eq(okrKeyResults.organizationId, orgId)))
    .limit(1);
  if (!kr) return { ok: false as const, error: "Гол үр дүн олдсонгүй." };

  const [row] = await db
    .select({
      level: okrObjectives.level, ownerUserId: okrObjectives.ownerUserId,
      cycleId: okrObjectives.cycleId, cycleStatus: okrCycles.status,
    })
    .from(okrObjectives)
    .innerJoin(okrCycles, eq(okrObjectives.cycleId, okrCycles.id))
    .where(and(eq(okrObjectives.id, kr.objectiveId), eq(okrObjectives.organizationId, orgId)))
    .limit(1);
  if (!row) return { ok: false as const, error: "Зорилго олдсонгүй." };
  if (!canManageObjective(row, userId, hasManage)) return { ok: false as const, error: "Эрх байхгүй." };
  return { ok: true as const, kr, obj: row, cycleStatus: row.cycleStatus };
}

// ── KR: үүсгэх ─────────────────────────────────────────────────
export async function createKeyResult(raw: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const perms   = await getMyPermissions();
    const hasManage = perms.includes("*") || perms.includes("okr:manage");

    const parsed = okrKeyResultSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const d = parsed.data;

    const [obj] = await db
      .select({ id: okrObjectives.id, level: okrObjectives.level, ownerUserId: okrObjectives.ownerUserId, cycleId: okrObjectives.cycleId })
      .from(okrObjectives)
      .where(and(eq(okrObjectives.id, d.objectiveId), eq(okrObjectives.organizationId, orgId)))
      .limit(1);
    if (!obj) return { ok: false, error: "Зорилго олдсонгүй." };
    if (!canManageObjective(obj, session.user.id, hasManage)) return { ok: false, error: "Эрх байхгүй." };

    const [cycle] = await db
      .select({ status: okrCycles.status })
      .from(okrCycles)
      .where(and(eq(okrCycles.id, obj.cycleId), eq(okrCycles.organizationId, orgId)))
      .limit(1);
    if (cycle?.status === "closed") return { ok: false, error: "Хаагдсан мөчлөгт өөрчлөлт хийх боломжгүй." };

    // binary — start=0, target=1 болгож жигдэлнэ
    const isBinary = d.unit === "binary";
    const startValue  = isBinary ? 0 : d.startValue;
    const targetValue = isBinary ? 1 : d.targetValue;
    const rawCurrent  = d.currentValue ?? startValue;
    const currentValue = isBinary ? (rawCurrent > 0 ? 1 : 0) : rawCurrent;

    const [row] = await db
      .insert(okrKeyResults)
      .values({
        objectiveId: d.objectiveId, organizationId: orgId, title: d.title, unit: d.unit,
        startValue: String(startValue), targetValue: String(targetValue), currentValue: String(currentValue),
        sortOrder: d.sortOrder,
      })
      .returning({ id: okrKeyResults.id });

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "okr.kr.created", targetType: "okr_key_result", targetId: row.id,
      summary: `Гол үр дүн "${d.title}" нэмлээ`, metadata: { unit: d.unit },
    });

    revalidatePath("/okr");
    revalidatePath("/okr/my");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Гол үр дүн нэмэхэд алдаа гарлаа." };
  }
}

// ── KR: ахиц шинэчлэх (checkin) ────────────────────────────────
export async function updateKeyResult(raw: unknown): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const perms   = await getMyPermissions();
    const hasManage = perms.includes("*") || perms.includes("okr:manage");

    const parsed = okrCheckinSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { keyResultId, note } = parsed.data;

    const loaded = await loadOwnedKeyResult(keyResultId, orgId, session.user.id, hasManage);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };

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
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const perms   = await getMyPermissions();
    const hasManage = perms.includes("*") || perms.includes("okr:manage");

    const loaded = await loadOwnedKeyResult(krId, orgId, session.user.id, hasManage);
    if (!loaded.ok) return loaded;
    if (loaded.cycleStatus === "closed") return { ok: false, error: CLOSED_CYCLE_ERR };

    await db.delete(okrKeyResults).where(and(eq(okrKeyResults.id, krId), eq(okrKeyResults.organizationId, orgId)));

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
