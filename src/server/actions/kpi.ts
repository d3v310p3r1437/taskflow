"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import { kpiDefinitions, kpiValues } from "@/db/schema/kpi";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { users, userOrgUnits } from "@/db/schema/users";
import { positions } from "@/db/schema/organizations";
import {
  requireSession,
  requirePermission,
  getSessionOrgId,
  getMyPermissions,
  AuthError,
} from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { headcountWhere } from "@/server/queries/headcount";
import { resolveScope, usersInUnits } from "@/server/queries/scope";
import { zodFieldErrors, type ActionResult } from "./types";
import { kpiDefinitionSchema, kpiValueSchema } from "@/lib/validators/kpi";
import { getAutoMetricDef, KPI_GRADE_LABELS } from "@/lib/kpi/metric-defs";
import { computeUserKpi, computeUsersKpi, isKpiApplicable, type UserKpiSummary } from "@/lib/kpi/compute";
import { KPI_GRADE, type KpiGrade, type KpiDefinition } from "@/db/schema/kpi";
import { isStandardKpiPeriod } from "@/lib/kpi/period";
import { and, eq, inArray, desc } from "drizzle-orm";
import { requireModule } from "@/lib/modules/state";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

function validatePeriod(periodStart: string, periodEnd: string): boolean {
  return isoDate.test(periodStart) && isoDate.test(periodEnd) && periodStart <= periodEnd;
}

// ── Types ─────────────────────────────────────────────────────
export type KpiScopeOptions = {
  positions: { id: string; name: string }[];
  users:     { id: string; lastName: string; firstName: string }[];
};

export type KpiDefinitionRow = KpiDefinition & { scopeLabel: string };

export type MyKpiData = UserKpiSummary & {
  periodStart: string;
  periodEnd:   string;
};

export type KpiReportRow = {
  userId:     string;
  lastName:   string;
  firstName:  string;
  totalScore: number | null;
  grade:      KpiGrade | null;
  kpiCount:   number;
  weightWarning: boolean;
};

export type KpiReportData = {
  scope:             "org" | "unit" | "self";
  employeeCount:     number;
  avgScore:          number | null;
  rows:              KpiReportRow[];
  gradeDistribution: { grade: KpiGrade; label: string; count: number }[];
};

// ── Scope options (manage form) ───────────────────────────────
export async function getKpiScopeOptions(): Promise<KpiScopeOptions> {
  await requireModule("kpi");
  const perms = await getMyPermissions();
  if (!(perms.includes("*") || perms.includes("kpi:manage"))) {
    return { positions: [], users: [] };
  }
  const orgId = await getSessionOrgId();

  const [posRows, userRows] = await Promise.all([
    db
      .select({ id: positions.id, name: positions.name })
      .from(positions)
      .where(eq(positions.organizationId, orgId))
      .orderBy(positions.sortOrder, positions.name),
    db
      .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
      .orderBy(users.lastName, users.firstName),
  ]);

  return { positions: posRows, users: userRows };
}

// ── List definitions (manage) ─────────────────────────────────
export async function listKpiDefinitions(): Promise<ActionResult<KpiDefinitionRow[]>> {
  try {
    await requirePermission("kpi:manage");
    const orgId = await getSessionOrgId();

    const rows = await db
      .select()
      .from(kpiDefinitions)
      .where(eq(kpiDefinitions.organizationId, orgId))
      .orderBy(kpiDefinitions.sortOrder, desc(kpiDefinitions.createdAt));

    // Scope label-д хэрэгтэй position/user нэрс
    const posIds  = rows.filter((r) => r.scopeType === "position" && r.scopeId).map((r) => r.scopeId!);
    const userIds = rows.filter((r) => r.scopeType === "user" && r.scopeId).map((r) => r.scopeId!);

    const [posRows, userRows] = await Promise.all([
      posIds.length
        ? db.select({ id: positions.id, name: positions.name }).from(positions).where(inArray(positions.id, posIds))
        : Promise.resolve([] as { id: string; name: string }[]),
      userIds.length
        ? db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName }).from(users).where(inArray(users.id, userIds))
        : Promise.resolve([] as { id: string; lastName: string; firstName: string }[]),
    ]);
    const posMap  = new Map(posRows.map((p) => [p.id, p.name]));
    const userMap = new Map(userRows.map((u) => [u.id, `${u.lastName} ${u.firstName}`]));

    const data: KpiDefinitionRow[] = rows.map((r) => ({
      ...r,
      scopeLabel:
        r.scopeType === "all"
          ? "Бүх ажилтан"
          : r.scopeType === "position"
          ? (r.scopeId && posMap.get(r.scopeId)) || "Албан тушаал"
          : (r.scopeId && userMap.get(r.scopeId)) || "Ажилтан",
    }));

    return { ok: true, data };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "KPI жагсаалт авахад алдаа гарлаа." };
  }
}

// ── Create ────────────────────────────────────────────────────
export async function createKpiDefinition(raw: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("kpi:manage");
    const orgId   = await getSessionOrgId();

    const parsed = kpiDefinitionSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const values = await buildDefinitionValues(parsed.data, orgId);
    if (!values.ok) return values;

    const [row] = await db
      .insert(kpiDefinitions)
      .values({ ...values.data, createdBy: session.user.id })
      .returning({ id: kpiDefinitions.id });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "kpi.definition.created",
      targetType: "kpi_definition",
      targetId: row.id,
      summary: `KPI "${parsed.data.name}" үүсгэлээ`,
      metadata: { source: parsed.data.source, scopeType: parsed.data.scopeType },
    });

    revalidatePath("/kpi");
    revalidatePath("/kpi");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "KPI үүсгэхэд алдаа гарлаа." };
  }
}

// ── Update ────────────────────────────────────────────────────
export async function updateKpiDefinition(id: string, raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("kpi:manage");
    const orgId   = await getSessionOrgId();

    const parsed = kpiDefinitionSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const [existing] = await db
      .select({ id: kpiDefinitions.id })
      .from(kpiDefinitions)
      .where(and(eq(kpiDefinitions.id, id), eq(kpiDefinitions.organizationId, orgId)))
      .limit(1);
    if (!existing) return { ok: false, error: "KPI олдсонгүй." };

    const values = await buildDefinitionValues(parsed.data, orgId);
    if (!values.ok) return values;

    await db
      .update(kpiDefinitions)
      .set({ ...values.data, updatedAt: new Date() })
      .where(and(eq(kpiDefinitions.id, id), eq(kpiDefinitions.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "kpi.definition.updated",
      targetType: "kpi_definition",
      targetId: id,
      summary: `KPI "${parsed.data.name}" засварлав`,
      metadata: {},
    });

    revalidatePath("/kpi");
    revalidatePath("/kpi");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "KPI засахад алдаа гарлаа." };
  }
}

// ── Toggle active ─────────────────────────────────────────────
export async function setKpiDefinitionActive(id: string, isActive: boolean): Promise<ActionResult> {
  try {
    const session = await requirePermission("kpi:manage");
    const orgId   = await getSessionOrgId();

    const [row] = await db
      .update(kpiDefinitions)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(kpiDefinitions.id, id), eq(kpiDefinitions.organizationId, orgId)))
      .returning({ id: kpiDefinitions.id, name: kpiDefinitions.name });
    if (!row) return { ok: false, error: "KPI олдсонгүй." };

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "kpi.definition.toggled",
      targetType: "kpi_definition",
      targetId: id,
      summary: `KPI "${row.name}" ${isActive ? "идэвхжүүлэв" : "идэвхгүй болгов"}`,
      metadata: { isActive },
    });

    revalidatePath("/kpi");
    revalidatePath("/kpi");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "KPI төлөв өөрчлөхөд алдаа гарлаа." };
  }
}

// ── Enter manual value ────────────────────────────────────────
export async function enterKpiValue(raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("kpi:manage");
    const orgId   = await getSessionOrgId();

    const parsed = kpiValueSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { kpiDefinitionId, userId, periodStart, periodEnd, actualValue, note } = parsed.data;

    if (!validatePeriod(periodStart, periodEnd)) {
      return { ok: false, error: "Хугацааны интервал буруу байна." };
    }
    // KPI-002 / Q-10: only whole months, quarters or years — otherwise the value never matches a view
    if (!isStandardKpiPeriod(periodStart, periodEnd)) {
      const msg = "Гар утгыг зөвхөн бүтэн сар, улирал эсвэл жилээр оруулна.";
      return { ok: false, error: msg, fieldErrors: { periodStart: msg } };
    }

    // Тодорхойлолт нь энэ org-д, manual эх сурвалжтай эсэх
    const [def] = await db
      .select({
        id:        kpiDefinitions.id,
        source:    kpiDefinitions.source,
        name:      kpiDefinitions.name,
        scopeType: kpiDefinitions.scopeType,
        scopeId:   kpiDefinitions.scopeId,
      })
      .from(kpiDefinitions)
      .where(and(eq(kpiDefinitions.id, kpiDefinitionId), eq(kpiDefinitions.organizationId, orgId)))
      .limit(1);
    if (!def) return { ok: false, error: "KPI олдсонгүй." };
    if (def.source !== "manual") {
      return { ok: false, error: "Зөвхөн гараар оруулах KPI-д утга оруулна." };
    }

    // Ажилтан энэ org-д харьяалагдах эсэх
    const [u] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.organizationId, orgId)))
      .limit(1);
    if (!u) return { ok: false, error: "Ажилтан олдсонгүй." };

    // KPI-ийн scope тухайн ажилтанд хамаарах эсэх (dead data сэргийлэх)
    if (def.scopeType !== "all") {
      let positionId: string | null = null;
      if (def.scopeType === "position") {
        const [uo] = await db
          .select({ positionId: userOrgUnits.positionId })
          .from(userOrgUnits)
          .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isPrimary, true)))
          .orderBy(userOrgUnits.orgUnitId) // compute.ts-ийн primary сонголттой тааруулах (parity)
          .limit(1);
        positionId = uo?.positionId ?? null;
      }
      if (!isKpiApplicable(def, positionId, userId)) {
        return { ok: false, error: "Энэ KPI тухайн ажилтанд хамаарахгүй." };
      }
    }

    await db
      .insert(kpiValues)
      .values({
        kpiDefinitionId,
        organizationId: orgId,
        userId,
        periodStart,
        periodEnd,
        actualValue: String(actualValue),
        note: note || null,
        enteredBy: session.user.id,
      })
      .onConflictDoUpdate({
        target: [kpiValues.kpiDefinitionId, kpiValues.userId, kpiValues.periodStart, kpiValues.periodEnd],
        set: { actualValue: String(actualValue), note: note || null, enteredBy: session.user.id },
      });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "kpi.value.entered",
      targetType: "kpi_definition",
      targetId: kpiDefinitionId,
      summary: `KPI "${def.name}"-д гараар утга оруулав`,
      metadata: { userId, periodStart, periodEnd, actualValue },
    });

    revalidatePath("/kpi");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "KPI утга оруулахад алдаа гарлаа." };
  }
}

// ── My KPI ────────────────────────────────────────────────────
export async function getMyKpi(periodStart: string, periodEnd: string): Promise<ActionResult<MyKpiData>> {
  try {
    await requireModule("kpi");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    if (!validatePeriod(periodStart, periodEnd)) {
      return { ok: false, error: "Хугацааны интервал буруу байна." };
    }

    const summary = await computeUserKpi({ orgId, userId: session.user.id, periodStart, periodEnd });
    return { ok: true, data: { ...summary, periodStart, periodEnd } };
  } catch (err) {
    if (err instanceof AuthError && err.code === "UNAUTHENTICATED") {
      return { ok: false, error: "Нэвтрэх шаардлагатай." };
    }
    return { ok: false, error: "KPI мэдээлэл авахад алдаа гарлаа." };
  }
}

// ── KPI for a specific user (manager) ─────────────────────────
export async function getKpiForUser(
  userId: string,
  periodStart: string,
  periodEnd: string,
): Promise<ActionResult<UserKpiSummary>> {
  try {
    await requireModule("kpi");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    if (!validatePeriod(periodStart, periodEnd)) {
      return { ok: false, error: "Хугацааны интервал буруу байна." };
    }

    // D-28: KPI's own scope keys (no longer borrowed from hr:read / hr:read:unit)
    const scope      = await resolveScope({ org: ["kpi:read", "kpi:manage"], unit: ["kpi:read:unit"] });
    const hasManage  = scope.kind === "org";
    const hasUnit    = scope.kind === "unit";
    const isSelf     = userId === session.user.id;

    if (!hasManage && !hasUnit && !isSelf) {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }

    // Ажилтан энэ org-д байгаа эсэх
    const [u] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.organizationId, orgId)))
      .limit(1);
    if (!u) return { ok: false, error: "Ажилтан олдсонгүй." };

    // :unit scope — тухайн ажилтан миний нэгжид байгаа эсэх
    // Q-31: any membership of the employee in the viewer's units counts (KPI-006)
    if (scope.kind === "unit" && !isSelf) {
      const inScope = (await usersInUnits(orgId, scope.unitIds)).includes(userId);
      if (!inScope) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }

    const summary = await computeUserKpi({ orgId, userId, periodStart, periodEnd });
    return { ok: true, data: summary };
  } catch (err) {
    if (err instanceof AuthError && err.code === "UNAUTHENTICATED") {
      return { ok: false, error: "Нэвтрэх шаардлагатай." };
    }
    return { ok: false, error: "KPI мэдээлэл авахад алдаа гарлаа." };
  }
}

// ── Report (3-level) ──────────────────────────────────────────
export async function getKpiReport(periodStart: string, periodEnd: string): Promise<ActionResult<KpiReportData>> {
  try {
    await requireModule("kpi");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();
    if (!validatePeriod(periodStart, periodEnd)) {
      return { ok: false, error: "Хугацааны интервал буруу байна." };
    }

    const resolved = await resolveScope({ org: ["kpi:read", "kpi:manage"], unit: ["kpi:read:unit"] }); // D-28
    const scope: "org" | "unit" | "self" = resolved.kind === "none" ? "self" : resolved.kind;

    // Target хэрэглэгчид
    let targetUsers: { userId: string; lastName: string; firstName: string }[] = [];

    if (scope === "self") {
      const [me] = await db
        .select({ userId: users.id, lastName: users.lastName, firstName: users.firstName })
        .from(users)
        .where(and(eq(users.id, userId), eq(users.organizationId, orgId)))
        .limit(1);
      targetUsers = me ? [me] : [];
    } else {
      const base = (tx: OrgTx) => tx
        .select({ userId: users.id, lastName: users.lastName, firstName: users.firstName })
        .from(employeeProfiles)
        .innerJoin(users, eq(employeeProfiles.userId, users.id));

      if (resolved.kind === "unit") {
        // KPI-006 / Q-31: anyone with a membership in the scope, once (no duplicate primary rows)
        const scopeUserIds = await usersInUnits(orgId, resolved.unitIds);
        if (scopeUserIds.length === 0) return { ok: true, data: emptyReport("unit") };
        targetUsers = await withOrg(orgId, (tx) => base(tx)
          .where(
            and(
              eq(employeeProfiles.organizationId, orgId),
              headcountWhere("active"), // KPI-008 / Q-13 performance population
              inArray(users.id, scopeUserIds),
            ),
          )
          .orderBy(users.lastName, users.firstName));
      } else {
        targetUsers = await withOrg(orgId, (tx) => base(tx)
          .where(and(eq(employeeProfiles.organizationId, orgId), headcountWhere("active")))
          .orderBy(users.lastName, users.firstName));
      }
    }

    if (targetUsers.length === 0) return { ok: true, data: emptyReport(scope) };

    const summaries = await computeUsersKpi({
      orgId,
      userIds: targetUsers.map((u) => u.userId),
      periodStart,
      periodEnd,
    });

    const rows: KpiReportRow[] = targetUsers.map((u) => {
      const s = summaries.get(u.userId);
      return {
        userId:     u.userId,
        lastName:   u.lastName,
        firstName:  u.firstName,
        totalScore: s?.totalScore ?? null,
        grade:      s?.totalGrade ?? null,
        kpiCount:   s?.kpiCount ?? 0,
        weightWarning: s?.weightWarning ?? false,
      };
    });
    rows.sort((a, b) => (b.totalScore ?? -1) - (a.totalScore ?? -1));

    const scored = rows.filter((r) => r.totalScore != null);
    const avgScore = scored.length > 0
      ? Math.round((scored.reduce((s, r) => s + (r.totalScore ?? 0), 0) / scored.length) * 10) / 10
      : null;

    const gradeDistribution = KPI_GRADE.map((g) => ({
      grade: g,
      label: KPI_GRADE_LABELS[g],
      count: rows.filter((r) => r.grade === g).length,
    }));

    return {
      ok: true,
      data: { scope, employeeCount: rows.length, avgScore, rows, gradeDistribution },
    };
  } catch (err) {
    if (err instanceof AuthError && err.code === "UNAUTHENTICATED") {
      return { ok: false, error: "Нэвтрэх шаардлагатай." };
    }
    return { ok: false, error: "KPI тайлан авахад алдаа гарлаа." };
  }
}

// ── Helpers ───────────────────────────────────────────────────
function emptyReport(scope: "org" | "unit" | "self"): KpiReportData {
  return {
    scope,
    employeeCount: 0,
    avgScore: null,
    rows: [],
    gradeDistribution: KPI_GRADE.map((g) => ({ grade: g, label: KPI_GRADE_LABELS[g], count: 0 })),
  };
}

type DefinitionInsertValues = {
  organizationId: string;
  name: string;
  description: string | null;
  source: string;
  autoMetric: string | null;
  unit: string;
  targetValue: string;
  weight: number;
  scopeType: string;
  scopeId: string | null;
  isActive: boolean;
  sortOrder: number;
};

/** Форм утгуудыг DB-д хадгалах хэлбэрт хөрвүүлж, scope/эх сурвалжийн бүрэн бүтэн байдлыг шалгана. */
async function buildDefinitionValues(
  data: import("@/lib/validators/kpi").KpiDefinitionInput,
  orgId: string,
): Promise<{ ok: true; data: DefinitionInsertValues } | { ok: false; error: string; fieldErrors?: Record<string, string> }> {
  const scopeId = data.scopeType === "all" ? null : (data.scopeId || null);

  // scope-ийн бай (position/user) энэ org-д байгаа эсэх
  if (data.scopeType === "position" && scopeId) {
    const [p] = await db
      .select({ id: positions.id })
      .from(positions)
      .where(and(eq(positions.id, scopeId), eq(positions.organizationId, orgId)))
      .limit(1);
    if (!p) return { ok: false, error: "Сонгосон албан тушаал олдсонгүй.", fieldErrors: { scopeId: "Албан тушаал буруу." } };
  }
  if (data.scopeType === "user" && scopeId) {
    const [u] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, scopeId), eq(users.organizationId, orgId)))
      .limit(1);
    if (!u) return { ok: false, error: "Сонгосон ажилтан олдсонгүй.", fieldErrors: { scopeId: "Ажилтан буруу." } };
  }

  // auto бол unit-ийг метрикийн тодорхойлолтоос авна (тайлбарын нэгдмэл байдлыг хангах)
  let unit = data.unit;
  let autoMetric: string | null = null;
  if (data.source === "auto") {
    const def = data.autoMetric ? getAutoMetricDef(data.autoMetric) : undefined;
    if (!def) return { ok: false, error: "Автомат хэмжигдэхүүн буруу.", fieldErrors: { autoMetric: "Хэмжигдэхүүн сонгоно уу." } };
    autoMetric = def.key;
    unit = def.unit;
  }

  return {
    ok: true,
    data: {
      organizationId: orgId,
      name:        data.name,
      description: data.description ? data.description : null,
      source:      data.source,
      autoMetric,
      unit,
      targetValue: String(data.targetValue),
      weight:      data.weight,
      scopeType:   data.scopeType,
      scopeId,
      isActive:    data.isActive,
      sortOrder:   data.sortOrder,
    },
  };
}
