"use server";

import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  reviewCycles, reviewSubjects, reviewAssignments,
  REVIEW_PEER_MIN, REVIEW_PEER_MAX, REVIEW_MIN_RESPONSES_DEFAULT,
  type ReviewCycleStatus, type ReviewRelationship,
} from "@/db/schema/review360";
import { users, userOrgUnits } from "@/db/schema/users";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { expectTransitioned, isStaleStateError } from "@/lib/state-guard";
import { requireSession, getSessionOrgId, AuthError } from "@/lib/rbac";
import { checkStartCycle, checkCloseCycle, peerShortageWarning, effectiveMinResponses } from "@/lib/review/gates";
import {
  resolveReviewScope, isReviewManager, filterUsersInScope, isSubjectInScope,
  type ReviewScope,
} from "@/lib/review/scope";
import { activeProfileFilter } from "@/lib/leave-guard";
import { writeAuditLog } from "@/lib/audit";
import { notify, notifyMany } from "@/lib/notify";
import { actionErrorMessage, zodFieldErrors, type ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

// ── Public types ───────────────────────────────────────────────

export type ReviewUserOption = { id: string; label: string };

export type ReviewCycleListItem = {
  id: string;
  title: string;
  periodStart: string;
  periodEnd: string;
  minResponses: number;
  status: ReviewCycleStatus;
  createdAt: Date;
  subjectCount: number;
  reviewerCount: number;
};

export type ReviewAssignmentItem = {
  id: string;
  reviewerUserId: string;
  lastName: string;
  firstName: string;
  relationship: ReviewRelationship;
  /** R360-002: null for anonymous groups (peer / report) — who submitted is shown only as a count */
  status: string | null;
};

export type ReviewSubjectItem = {
  subjectId: string;
  subjectUserId: string;
  lastName: string;
  firstName: string;
  assignments: ReviewAssignmentItem[];
  /** R360-002: submitted / assigned per group (self excluded) */
  progress: { relationship: ReviewRelationship; submitted: number; total: number }[];
};

export type ReviewCycleDetail = {
  id: string;
  title: string;
  periodStart: string;
  periodEnd: string;
  minResponses: number;
  status: ReviewCycleStatus;
  createdAt: Date;
  canMutate: boolean;   // start/close/subject нэмэх-хасах эрх (hasManage эсвэл үүсгэгч)
  subjects: ReviewSubjectItem[];
};

// ── Schemas ────────────────────────────────────────────────────

const cycleSchema = z
  .object({
    title:        z.string().min(1, "Гарчиг оруулна уу.").max(500, "Гарчиг хамгийн ихдээ 500 тэмдэгт."),
    periodStart:  z.string().min(1, "Эхлэх огноо оруулна уу."),
    periodEnd:    z.string().min(1, "Дуусах огноо оруулна уу."),
    // Доод хязгаар 2 — 1 бол peer/report бүлгийн нуулт хэзээ ч идэвхжихгүй тул ганц
    // үнэлэгчийн оноо групп avg болж шууд илэрхийлэгдэнэ (деанонимжина).
    minResponses: z.coerce.number().int("Бүхэл тоо байна.").min(3, "Хамгийн багадаа 3 (Q-15).").max(50, "Хамгийн ихдээ 50."),
  })
  .refine((d) => d.periodEnd >= d.periodStart, {
    message: "Дуусах огноо эхлэхээс өмнө байж болохгүй.",
    path:    ["periodEnd"],
  });

// ── Helpers ────────────────────────────────────────────────────

// Өгсөн userId-уудаас тухайн org-д харьяалагдах, ИДЭВХТЭЙ ажилтнуудыг л үлдээнэ.
// Cross-tenant/архивласан хэрэглэгч шургуулахаас сэргийлнэ (survey resolveTargets хэв маяг).
async function resolveActiveOrgUserIds(orgId: string, userIds: string[]): Promise<string[]> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return [];
  const rows = await withOrg(orgId, (tx) => tx
    .select({ id: users.id })
    .from(users)
    .leftJoin(
      employeeProfiles,
      and(eq(employeeProfiles.userId, users.id), eq(employeeProfiles.organizationId, users.organizationId)),
    )
    .where(and(
      eq(users.organizationId, orgId),
      eq(users.isActive, true),
      inArray(users.id, ids),
      activeProfileFilter,
    )));
  return rows.map((r) => r.id);
}

async function loadCycle(id: string, orgId: string) {
  const [row] = await db
    .select()
    .from(reviewCycles)
    .where(and(eq(reviewCycles.id, id), eq(reviewCycles.organizationId, orgId)))
    .limit(1);
  return row ?? null;
}

// Scope helper-ууд (resolveReviewScope / filterUsersInScope / isSubjectInScope) нь
// @/lib/review/scope-д — review-report.ts мөн эндээс дуудна (drift байхгүй, нэг эх сурвалж).

// Нэвтрэх гейт — review:manage ЭСВЭЛ review:manage:unit (аль нэг). Эрхгүй бол FORBIDDEN.
type ReviewSession = Awaited<ReturnType<typeof requireSession>>;

async function requireReviewManager(): Promise<{
  session: ReviewSession; userId: string; orgId: string; scope: ReviewScope;
}> {
  const session = await requireSession();
  const orgId   = await getSessionOrgId();
  const scope   = await resolveReviewScope(session.user.id, orgId);
  if (!isReviewManager(scope)) {
    throw new AuthError("FORBIDDEN", "Энэ үйлдлийг гүйцэтгэх эрх байхгүй.");
  }
  return { session, userId: session.user.id, orgId, scope };
}

// Өгсөн мөчлөгүүдээс scope доторх subject-тэй мөчлөгийн id-уудыг буцаана (batch, N+1-гүй).
async function cycleIdsWithScopedSubject(
  cycleIds: string[],
  scope: ReviewScope,
  orgId: string,
): Promise<Set<string>> {
  if (scope.hasManage) return new Set(cycleIds);
  if (!scope.unitScope || scope.unitScope.size === 0 || cycleIds.length === 0) return new Set();

  const rows = await db
    .select({ cycleId: reviewSubjects.cycleId, uid: reviewSubjects.subjectUserId })
    .from(reviewSubjects)
    .where(and(inArray(reviewSubjects.cycleId, cycleIds), eq(reviewSubjects.organizationId, orgId)));
  const scopedUsers = new Set(await filterUsersInScope(rows.map((r) => r.uid), scope));
  const out = new Set<string>();
  for (const r of rows) if (scopedUsers.has(r.uid)) out.add(r.cycleId);
  return out;
}

// Өгсөн мөчлөгүүдийн subject-уудыг scope-оор шүүж буцаана (batch). hasManage → бүгд.
async function scopedSubjectRows(
  cycleIds: string[],
  scope: ReviewScope,
  orgId: string,
): Promise<{ subjectId: string; cycleId: string; uid: string }[]> {
  if (cycleIds.length === 0) return [];
  const rows = await db
    .select({ subjectId: reviewSubjects.id, cycleId: reviewSubjects.cycleId, uid: reviewSubjects.subjectUserId })
    .from(reviewSubjects)
    .where(and(inArray(reviewSubjects.cycleId, cycleIds), eq(reviewSubjects.organizationId, orgId)));
  if (scope.hasManage) return rows;
  const scopedUsers = new Set(await filterUsersInScope(rows.map((r) => r.uid), scope));
  return rows.filter((r) => scopedUsers.has(r.uid));
}

// ХАРАХ эрх — hasManage ЭСВЭЛ үүсгэгч ЭСВЭЛ scope доторх subject-тэй.
async function canViewCycle(
  cycle: { id: string; createdBy: string },
  scope: ReviewScope,
  userId: string,
  orgId: string,
): Promise<boolean> {
  if (scope.hasManage) return true;
  if (cycle.createdBy === userId) return true;
  const set = await cycleIdsWithScopedSubject([cycle.id], scope, orgId);
  return set.has(cycle.id);
}

// МУТАЦИ эрх (start/close/remove/subject нэмэх) — hasManage ЭСВЭЛ ҮҮСГЭГЧ Л.
// scope доторх subject-тэй байх нь мутаци эрх ӨГӨХГҮЙ (org мөчлөгийг нэгжийн менежер хаахаас сэргийлнэ).
function canMutateCycle(
  cycle: { createdBy: string },
  scope: ReviewScope,
  userId: string,
): boolean {
  return scope.hasManage || cycle.createdBy === userId;
}

// ── getReviewCycles (list) ─────────────────────────────────────

export async function getReviewCycles(): Promise<ActionResult<ReviewCycleListItem[]>> {
  try {
    await requireModule("review360");
    const { userId, orgId, scope } = await requireReviewManager();

    const allRows = await db
      .select()
      .from(reviewCycles)
      .where(eq(reviewCycles.organizationId, orgId))
      .orderBy(desc(reviewCycles.createdAt));

    if (allRows.length === 0) return { ok: true, data: [] };

    let rows = allRows;
    let sMap: Map<string, number>;
    let rMap: Map<string, number>;

    if (scope.hasManage) {
      const ids = allRows.map((r) => r.id);
      const [subjCounts, revCounts] = await Promise.all([
        db
          .select({ cycleId: reviewSubjects.cycleId, cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
          .from(reviewSubjects)
          .where(and(inArray(reviewSubjects.cycleId, ids), eq(reviewSubjects.organizationId, orgId)))
          .groupBy(reviewSubjects.cycleId),
        db
          .select({ cycleId: reviewSubjects.cycleId, cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
          .from(reviewAssignments)
          .innerJoin(reviewSubjects, eq(reviewAssignments.subjectId, reviewSubjects.id))
          .where(and(inArray(reviewSubjects.cycleId, ids), eq(reviewAssignments.organizationId, orgId)))
          .groupBy(reviewSubjects.cycleId),
      ]);
      sMap = new Map(subjCounts.map((r) => [r.cycleId, r.cnt]));
      rMap = new Map(revCounts.map((r) => [r.cycleId, r.cnt]));
    } else {
      // :unit менежер — өөрийн үүсгэсэн ∪ scope доторх subject-тэй мөчлөг л харна.
      // Тоолол мөн ЗӨВХӨН scope доторх subject дээр (list↔detail зөрүү + count leak сэргийлнэ).
      const scopedSubs = await scopedSubjectRows(allRows.map((r) => r.id), scope, orgId);
      const scopedByCycle = new Map<string, string[]>();
      for (const s of scopedSubs) {
        if (!scopedByCycle.has(s.cycleId)) scopedByCycle.set(s.cycleId, []);
        scopedByCycle.get(s.cycleId)!.push(s.subjectId);
      }
      rows = allRows.filter((r) => r.createdBy === userId || scopedByCycle.has(r.id));
      if (rows.length === 0) return { ok: true, data: [] };

      sMap = new Map([...scopedByCycle].map(([cid, subjectIds]) => [cid, subjectIds.length]));

      const scopedSubjectIds = scopedSubs.map((s) => s.subjectId);
      const revCounts = scopedSubjectIds.length
        ? await db
            .select({ cycleId: reviewSubjects.cycleId, cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
            .from(reviewAssignments)
            .innerJoin(reviewSubjects, eq(reviewAssignments.subjectId, reviewSubjects.id))
            .where(and(inArray(reviewAssignments.subjectId, scopedSubjectIds), eq(reviewAssignments.organizationId, orgId)))
            .groupBy(reviewSubjects.cycleId)
        : [];
      rMap = new Map(revCounts.map((r) => [r.cycleId, r.cnt]));
    }

    return {
      ok: true,
      data: rows.map((r) => ({
        id:            r.id,
        title:         r.title,
        periodStart:   r.periodStart,
        periodEnd:     r.periodEnd,
        minResponses:  r.minResponses,
        status:        r.status as ReviewCycleStatus,
        createdAt:     r.createdAt,
        subjectCount:  sMap.get(r.id) ?? 0,
        reviewerCount: rMap.get(r.id) ?? 0,
      })),
    };
  } catch {
    return { ok: false, error: "360° мөчлөгүүд ачаалахад алдаа гарлаа." };
  }
}

// ── getReviewCycleById (detail) ────────────────────────────────

export async function getReviewCycleById(id: string): Promise<ActionResult<ReviewCycleDetail>> {
  try {
    await requireModule("review360");
    const { userId, orgId, scope } = await requireReviewManager();

    const cycle = await loadCycle(id, orgId);
    if (!cycle) return { ok: false, error: "Мөчлөг олдсонгүй." };
    if (!(await canViewCycle(cycle, scope, userId, orgId))) {
      return { ok: false, error: "Мөчлөг олдсонгүй." };
    }

    const allSubjRows = await db
      .select({
        subjectId:     reviewSubjects.id,
        subjectUserId: reviewSubjects.subjectUserId,
        lastName:      users.lastName,
        firstName:     users.firstName,
      })
      .from(reviewSubjects)
      .innerJoin(users, eq(reviewSubjects.subjectUserId, users.id))
      .where(and(eq(reviewSubjects.cycleId, id), eq(reviewSubjects.organizationId, orgId)))
      .orderBy(asc(users.lastName), asc(users.firstName));

    // :unit менежер — зөвхөн scope доторх subject-ийг л харна (өөр нэгжийн ажилтны 360°
    // явцыг org мөчлөгөөр дамжуулан харахаас сэргийлнэ).
    let subjRows = allSubjRows;
    if (!scope.hasManage) {
      const scopedUsers = new Set(await filterUsersInScope(allSubjRows.map((s) => s.subjectUserId), scope));
      subjRows = allSubjRows.filter((s) => scopedUsers.has(s.subjectUserId));
    }

    const subjectIds = subjRows.map((s) => s.subjectId);
    const asgnRows = subjectIds.length
      ? await db
          .select({
            id:             reviewAssignments.id,
            subjectId:      reviewAssignments.subjectId,
            reviewerUserId: reviewAssignments.reviewerUserId,
            lastName:       users.lastName,
            firstName:      users.firstName,
            relationship:   reviewAssignments.relationship,
            status:         reviewAssignments.status,
          })
          .from(reviewAssignments)
          .innerJoin(users, eq(reviewAssignments.reviewerUserId, users.id))
          .where(and(inArray(reviewAssignments.subjectId, subjectIds), eq(reviewAssignments.organizationId, orgId)))
          .orderBy(asc(users.lastName), asc(users.firstName))
      : [];

    const asgnBySubject = new Map<string, ReviewAssignmentItem[]>();
    const progressBySubject = new Map<string, Map<ReviewRelationship, { submitted: number; total: number }>>();
    for (const a of asgnRows) {
      const rel = a.relationship as ReviewRelationship;
      if (!asgnBySubject.has(a.subjectId)) asgnBySubject.set(a.subjectId, []);
      asgnBySubject.get(a.subjectId)!.push({
        id:             a.id,
        reviewerUserId: a.reviewerUserId,
        lastName:       a.lastName,
        firstName:      a.firstName,
        relationship:   rel,
        // R360-002 / Q-15: per-person status only for the named roles; anonymous groups as counts
        status:         rel === "peer" || rel === "report" ? null : a.status,
      });
      if (rel !== "self") {
        const m = progressBySubject.get(a.subjectId) ?? new Map();
        const g = m.get(rel) ?? { submitted: 0, total: 0 };
        g.total++;
        if (a.status === "submitted") g.submitted++;
        m.set(rel, g);
        progressBySubject.set(a.subjectId, m);
      }
    }

    return {
      ok: true,
      data: {
        id:           cycle.id,
        title:        cycle.title,
        periodStart:  cycle.periodStart,
        periodEnd:    cycle.periodEnd,
        minResponses: cycle.minResponses,
        status:       cycle.status as ReviewCycleStatus,
        createdAt:    cycle.createdAt,
        canMutate:    canMutateCycle(cycle, scope, userId),
        subjects: subjRows.map((s) => ({
          subjectId:     s.subjectId,
          subjectUserId: s.subjectUserId,
          lastName:      s.lastName,
          firstName:     s.firstName,
          assignments:   asgnBySubject.get(s.subjectId) ?? [],
          progress: [...(progressBySubject.get(s.subjectId) ?? new Map()).entries()].map(([relationship, g]) => ({ relationship, ...g })),
        })),
      },
    };
  } catch {
    return { ok: false, error: "Мөчлөг ачаалахад алдаа гарлаа." };
  }
}

// ── createReviewCycle ──────────────────────────────────────────

export async function createReviewCycle(
  data: { title: string; periodStart: string; periodEnd: string; minResponses?: number | string },
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireModule("review360");
    const { session, orgId } = await requireReviewManager();

    const parsed = cycleSchema.safeParse({
      ...data,
      minResponses: data.minResponses ?? REVIEW_MIN_RESPONSES_DEFAULT,
    });
    if (!parsed.success) {
      return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const d = parsed.data;

    const [row] = await db
      .insert(reviewCycles)
      .values({
        organizationId: orgId,
        title:          d.title,
        periodStart:    d.periodStart,
        periodEnd:      d.periodEnd,
        minResponses:   d.minResponses,
        status:         "draft",
        createdBy:      session.user.id,
      })
      .returning({ id: reviewCycles.id });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "review_cycle.created",
      targetType:     "review_cycle",
      targetId:       row.id,
      targetLabel:    d.title,
      summary:        `"${d.title}" 360° мөчлөг үүслээ.`,
    });

    revalidatePath("/evaluations/360");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Мөчлөг үүсгэхэд алдаа гарлаа." };
  }
}

// ── addReviewSubjects — subject нэмэх (+ self assignment автомат) ──
// draft/active: нэмэх зөвшөөрнө. closed: түгжигдэнэ.

export async function addReviewSubjects(
  cycleId: string,
  userIds: string[],
): Promise<ActionResult<{ added: number }>> {
  try {
    await requireModule("review360");
    const { session, userId, orgId, scope } = await requireReviewManager();

    const cycle = await loadCycle(cycleId, orgId);
    if (!cycle) return { ok: false, error: "Мөчлөг олдсонгүй." };
    if (!canMutateCycle(cycle, scope, userId)) return { ok: false, error: "Энэ мөчлөгт ажилтан нэмэх эрх байхгүй." };
    if (cycle.status === "closed") return { ok: false, error: "Хаагдсан мөчлөгт ажилтан нэмэх боломжгүй." };

    let validIds = await resolveActiveOrgUserIds(orgId, userIds);
    // :unit менежер — зөвхөн scope доторх ажилтныг л нэмнэ (fail-closed).
    validIds = await filterUsersInScope(validIds, scope);
    if (validIds.length === 0) return { ok: false, error: "Scope доторх идэвхтэй ажилтан сонгоно уу." };

    const added = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(reviewSubjects)
        .values(validIds.map((uid) => ({ cycleId, organizationId: orgId, subjectUserId: uid })))
        .onConflictDoNothing()
        .returning({ id: reviewSubjects.id, subjectUserId: reviewSubjects.subjectUserId });

      // Шинэ subject бүрд self assignment автомат (reviewer=subject).
      if (inserted.length > 0) {
        await tx
          .insert(reviewAssignments)
          .values(inserted.map((s) => ({
            subjectId:      s.id,
            organizationId: orgId,
            reviewerUserId: s.subjectUserId,
            relationship:   "self" as const,
          })))
          .onConflictDoNothing();
      }
      return inserted.length;
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "review_cycle.subjects_added",
      targetType:     "review_cycle",
      targetId:       cycleId,
      targetLabel:    cycle.title,
      summary:        `360° мөчлөгт ${added} ажилтан нэмэгдлээ.`,
      metadata:       { added },
    });

    revalidatePath(`/evaluations/360/${cycleId}`);
    return { ok: true, data: { added } };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Ажилтан нэмэхэд алдаа гарлаа." };
  }
}

// ── removeReviewSubject — draft ҮЕД Л ──────────────────────────

export async function removeReviewSubject(subjectId: string): Promise<ActionResult> {
  try {
    await requireModule("review360");
    const { userId, orgId, scope } = await requireReviewManager();

    const [row] = await db
      .select({ cycleId: reviewSubjects.cycleId, status: reviewCycles.status, createdBy: reviewCycles.createdBy })
      .from(reviewSubjects)
      .innerJoin(reviewCycles, eq(reviewSubjects.cycleId, reviewCycles.id))
      .where(and(eq(reviewSubjects.id, subjectId), eq(reviewSubjects.organizationId, orgId)))
      .limit(1);
    if (!row) return { ok: false, error: "Ажилтан олдсонгүй." };
    if (!canMutateCycle(row, scope, userId)) return { ok: false, error: "Энэ мөчлөгөөс ажилтан хасах эрх байхгүй." };
    if (row.status !== "draft") {
      return { ok: false, error: "Зөвхөн ноорог мөчлөгөөс ажилтан хасах боломжтой." };
    }

    // review_assignments нь CASCADE-аар устана.
    await db
      .delete(reviewSubjects)
      .where(and(eq(reviewSubjects.id, subjectId), eq(reviewSubjects.organizationId, orgId)));

    revalidatePath(`/evaluations/360/${row.cycleId}`);
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Ажилтан хасахад алдаа гарлаа." };
  }
}

// ── getReviewerSuggestions — manager/report авто-санал (fail-soft) ──

export async function getReviewerSuggestions(
  subjectId: string,
): Promise<ActionResult<{ managers: ReviewUserOption[]; reports: ReviewUserOption[] }>> {
  try {
    await requireModule("review360");
    const { userId, orgId, scope } = await requireReviewManager();

    const [subject] = await db
      .select({
        subjectUserId: reviewSubjects.subjectUserId,
        cycleId:       reviewSubjects.cycleId,
        createdBy:     reviewCycles.createdBy,
      })
      .from(reviewSubjects)
      .innerJoin(reviewCycles, eq(reviewSubjects.cycleId, reviewCycles.id))
      .where(and(eq(reviewSubjects.id, subjectId), eq(reviewSubjects.organizationId, orgId)))
      .limit(1);
    if (!subject) return { ok: false, error: "Ажилтан олдсонгүй." };
    // ХАРАХ эрх + subject scope-д (өөрийн subject-д л reviewer санал авна).
    if (!(await canViewCycle({ id: subject.cycleId, createdBy: subject.createdBy }, scope, userId, orgId))
        || !(await isSubjectInScope(subject.subjectUserId, scope))) {
      return { ok: false, error: "Ажилтан олдсонгүй." };
    }
    const subjectUserId = subject.subjectUserId;

    // subject-ийн primary нэгж + өөрийн удирддаг нэгжүүд
    const myUnits = await db
      .select({ orgUnitId: userOrgUnits.orgUnitId, isPrimary: userOrgUnits.isPrimary, isManager: userOrgUnits.isManager })
      .from(userOrgUnits)
      .where(eq(userOrgUnits.userId, subjectUserId));

    const primaryUnitIds = myUnits.filter((u) => u.isPrimary).map((u) => u.orgUnitId);
    const managedUnitIds = myUnits.filter((u) => u.isManager).map((u) => u.orgUnitId);

    const labelExpr = sql<string>`concat(${users.lastName}, ' ', ${users.firstName})`;

    // managers: primary нэгжийн is_manager (өөрийг хасна) — олдохгүй бол хоосон (fail-soft)
    const managers = primaryUnitIds.length
      ? await withOrg(orgId, (tx) => tx
          .selectDistinct({ id: users.id, label: labelExpr.as("label") })
          .from(userOrgUnits)
          .innerJoin(users, eq(userOrgUnits.userId, users.id))
          .leftJoin(
            employeeProfiles,
            and(eq(employeeProfiles.userId, users.id), eq(employeeProfiles.organizationId, users.organizationId)),
          )
          .where(and(
            eq(users.organizationId, orgId),
            eq(users.isActive, true),
            eq(userOrgUnits.isManager, true),
            inArray(userOrgUnits.orgUnitId, primaryUnitIds),
            ne(users.id, subjectUserId),
            activeProfileFilter,
          ))
          .orderBy(asc(users.lastName), asc(users.firstName)))
      : [];

    // reports: subject-ийн удирддаг нэгж(үүд)-ийн primary гишүүд (өөрийг хасна)
    const reports = managedUnitIds.length
      ? await withOrg(orgId, (tx) => tx
          .selectDistinct({ id: users.id, label: labelExpr.as("label") })
          .from(userOrgUnits)
          .innerJoin(users, eq(userOrgUnits.userId, users.id))
          .leftJoin(
            employeeProfiles,
            and(eq(employeeProfiles.userId, users.id), eq(employeeProfiles.organizationId, users.organizationId)),
          )
          .where(and(
            eq(users.organizationId, orgId),
            eq(users.isActive, true),
            eq(userOrgUnits.isPrimary, true),
            inArray(userOrgUnits.orgUnitId, managedUnitIds),
            ne(users.id, subjectUserId),
            activeProfileFilter,
          ))
          .orderBy(asc(users.lastName), asc(users.firstName)))
      : [];

    return { ok: true, data: { managers, reports } };
  } catch {
    return { ok: false, error: "Санал ачаалахад алдаа гарлаа." };
  }
}

// ── setReviewers — нэг subject-ийн нэг relationship-ийн үнэлэгч ──
// self-ийг ЭНД тохируулахгүй (subject нэмэхэд автомат). manager/peer/report.
// draft: яг userIds болгож синк (нэмэх+хасах). active: зөвхөн НЭМНЭ (хасахгүй).

export async function setReviewers(
  subjectId: string,
  relationship: Exclude<ReviewRelationship, "self">,
  userIds: string[],
): Promise<ActionResult<{ added: number }>> {
  try {
    await requireModule("review360");
    const { session, userId, orgId, scope } = await requireReviewManager();

    if (relationship === "manager" || relationship === "peer" || relationship === "report") {
      // ok
    } else {
      return { ok: false, error: "Буруу төрөл." };
    }

    const [row] = await db
      .select({
        subjectUserId: reviewSubjects.subjectUserId,
        cycleId:       reviewSubjects.cycleId,
        status:        reviewCycles.status,
        createdBy:     reviewCycles.createdBy,
      })
      .from(reviewSubjects)
      .innerJoin(reviewCycles, eq(reviewSubjects.cycleId, reviewCycles.id))
      .where(and(eq(reviewSubjects.id, subjectId), eq(reviewSubjects.organizationId, orgId)))
      .limit(1);
    if (!row) return { ok: false, error: "Ажилтан олдсонгүй." };
    // ХАРАХ эрх + subject scope-д (өөрийн subject-д reviewer томилно). reviewer нь дурын ажилтан.
    if (!(await canViewCycle({ id: row.cycleId, createdBy: row.createdBy }, scope, userId, orgId))
        || !(await isSubjectInScope(row.subjectUserId, scope))) {
      return { ok: false, error: "Энэ ажилтанд үнэлэгч томилох эрх байхгүй." };
    }
    if (row.status === "closed") return { ok: false, error: "Хаагдсан мөчлөгийг өөрчлөх боломжгүй." };

    // Идэвхтэй, org-ийн ажилтан + subject өөрөө биш (self-ээс бусад relationship)
    let validIds = await resolveActiveOrgUserIds(orgId, userIds);
    validIds = validIds.filter((id) => id !== row.subjectUserId);

    // Тухайн subject-ийн БҮХ relationship-ийн одоо байгаа assignment.
    // UNIQUE нь (subject_id, reviewer_user_id) — нэг хүн нэг subject-т ганц л relationship
    // барина. Тиймээс өөр төрлөөр аль хэдийн томилогдсон хүнийг ЭНД дахин нэмж болохгүй
    // (insert onConflictDoNothing чимээгүй no-op болж, тоолол/notify хуурамч болно).
    const allExisting = await db
      .select({
        id:             reviewAssignments.id,
        reviewerUserId: reviewAssignments.reviewerUserId,
        relationship:   reviewAssignments.relationship,
      })
      .from(reviewAssignments)
      .where(and(
        eq(reviewAssignments.subjectId, subjectId),
        eq(reviewAssignments.organizationId, orgId),
      ));

    const sameRel    = allExisting.filter((e) => e.relationship === relationship);
    const sameRelIds = new Set(sameRel.map((e) => e.reviewerUserId));
    const otherRelIds = new Set(
      allExisting.filter((e) => e.relationship !== relationship).map((e) => e.reviewerUserId),
    );

    // Өөр төрлөөр томилогдсон хүнийг энэ төрөлд нэмэхийг тодорхой татгалзана.
    const blocked = validIds.filter((id) => otherRelIds.has(id));
    if (blocked.length > 0) {
      return {
        ok: false,
        error: `${blocked.length} ажилтан өмнө нь өөр төрлөөр томилогдсон байна. Эхлээд тэдгээрийг өмнөх төрлөөс хасна уу.`,
      };
    }

    const isDraft = row.status === "draft";
    const desired = new Set(validIds);
    const toAdd = validIds.filter((id) => !sameRelIds.has(id));
    // draft үед л хасна; active үед хасахгүй (нэмэх зөвшөөрнө).
    const toRemove = isDraft
      ? sameRel.filter((e) => !desired.has(e.reviewerUserId))
      : [];

    // peer тооны хязгаар — эцсийн үр дүнгээр шалгана
    if (relationship === "peer") {
      const finalCount = isDraft
        ? desired.size
        : sameRelIds.size + toAdd.length;
      if (finalCount > REVIEW_PEER_MAX) {
        return { ok: false, error: `Хамт олон хамгийн ихдээ ${REVIEW_PEER_MAX} байна.` };
      }
      if (finalCount > 0 && finalCount < REVIEW_PEER_MIN) {
        return { ok: false, error: `Хамт олон хамгийн багадаа ${REVIEW_PEER_MIN} байна.` };
      }
    }

    await db.transaction(async (tx) => {
      if (toRemove.length > 0) {
        await tx.delete(reviewAssignments).where(
          inArray(reviewAssignments.id, toRemove.map((r) => r.id)),
        );
      }
      if (toAdd.length > 0) {
        await tx
          .insert(reviewAssignments)
          .values(toAdd.map((uid) => ({
            subjectId,
            organizationId: orgId,
            reviewerUserId: uid,
            relationship,
          })))
          .onConflictDoNothing();
      }
    });

    // active мөчлөгт шинэ үнэлэгчид нэмэгдвэл notify (мөчлөг эхэлсэн тул).
    if (row.status === "active" && toAdd.length > 0) {
      {
        void notifyMany({
          organizationId: orgId,
          userIds:        toAdd,
          actorId:        session.user.id,
          type:           "review.assigned",
          title:          "360° санал өгөх үнэлгээ",
          body:           "Танд 360° санал өгөх ажилтан томилогдлоо.",
          link:           "/evaluations/360/my",
        });
      }
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "review_cycle.reviewers_set",
      targetType:     "review_subject",
      targetId:       subjectId,
      summary:        `Үнэлэгч (${relationship}) шинэчлэгдлээ: +${toAdd.length}, -${toRemove.length}.`,
      metadata:       { relationship, added: toAdd.length, removed: toRemove.length },
    });

    revalidatePath(`/evaluations/360/${row.cycleId}`);
    return { ok: true, data: { added: toAdd.length } };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Үнэлэгч хадгалахад алдаа гарлаа." };
  }
}

// ── startReviewCycle — draft → active (+ notify бүх үнэлэгчид) ──

export async function startReviewCycle(cycleId: string): Promise<ActionResult<{ warning?: string }>> {
  try {
    await requireModule("review360");
    const { session, userId, orgId, scope } = await requireReviewManager();

    const cycle = await loadCycle(cycleId, orgId);
    if (!cycle) return { ok: false, error: "Мөчлөг олдсонгүй." };
    if (!canMutateCycle(cycle, scope, userId)) return { ok: false, error: "Энэ мөчлөгийг эхлүүлэх эрх байхгүй." };
    // Status first, before the count query (same order as before the extraction).
    const statusCheck = checkStartCycle(cycle.status, 1);
    if (!statusCheck.ok) return { ok: false, error: statusCheck.error };

    // Subject-гүй мөчлөг эхлүүлэх утгагүй
    const [{ cnt }] = await db
      .select({ cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
      .from(reviewSubjects)
      .where(and(eq(reviewSubjects.cycleId, cycleId), eq(reviewSubjects.organizationId, orgId)));
    // Q-16 / R360-004: every subject has ≥1 manager; too few peers → warning (their group stays hidden)
    const relRows = await db
      .select({
        subjectId: reviewSubjects.id,
        lastName:  users.lastName,
        firstName: users.firstName,
        managers:  sql<number>`count(${reviewAssignments.id}) filter (where ${reviewAssignments.relationship} = 'manager')::int`,
        peers:     sql<number>`count(${reviewAssignments.id}) filter (where ${reviewAssignments.relationship} = 'peer')::int`,
      })
      .from(reviewSubjects)
      .innerJoin(users, eq(reviewSubjects.subjectUserId, users.id))
      .leftJoin(reviewAssignments, eq(reviewAssignments.subjectId, reviewSubjects.id))
      .where(and(eq(reviewSubjects.cycleId, cycleId), eq(reviewSubjects.organizationId, orgId)))
      .groupBy(reviewSubjects.id, users.lastName, users.firstName);
    const label = (r: { lastName: string; firstName: string }) => `${r.lastName} ${r.firstName}`.trim();
    const startCheck = checkStartCycle(cycle.status, cnt, relRows.filter((r) => r.managers === 0).map(label));
    if (!startCheck.ok) return { ok: false, error: startCheck.error };
    const warning = peerShortageWarning(
      relRows.filter((r) => r.peers < effectiveMinResponses(cycle.minResponses)).map(label),
      effectiveMinResponses(cycle.minResponses),
    );

    await db
      .update(reviewCycles)
      .set({ status: "active", updatedAt: new Date() })
      // R360-005: only from the state that was checked
      .where(and(eq(reviewCycles.id, cycleId), eq(reviewCycles.organizationId, orgId), eq(reviewCycles.status, cycle.status)))
      .returning({ id: reviewCycles.id })
      .then(expectTransitioned);

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "review_cycle.started",
      targetType:     "review_cycle",
      targetId:       cycleId,
      targetLabel:    cycle.title,
      summary:        `"${cycle.title}" 360° мөчлөг идэвхжлээ.`,
    });

    // Бүх үнэлэгчид мэдэгдэл (fire-and-forget). notify нь actor==user бол алгасна.
    void (async () => {
      const reviewerRows = await db
        .selectDistinct({ reviewerUserId: reviewAssignments.reviewerUserId })
        .from(reviewAssignments)
        .innerJoin(reviewSubjects, eq(reviewAssignments.subjectId, reviewSubjects.id))
        .where(and(eq(reviewSubjects.cycleId, cycleId), eq(reviewSubjects.organizationId, orgId)));
      await Promise.all(reviewerRows.map((r) =>
        notify({
          organizationId: orgId,
          userId:         r.reviewerUserId,
          actorId:        session.user.id,
          type:           "review.cycle_started",
          title:          "360° санал өгөх нээгдлээ",
          body:           `"${cycle.title}" 360° санал өгөх мөчлөг эхэллээ.`,
          link:           "/evaluations/360/my",
        }),
      ));
    })();

    revalidatePath("/evaluations/360");
    revalidatePath(`/evaluations/360/${cycleId}`);
    return { ok: true, data: { warning } };
  } catch (err) {
    if (isStaleStateError(err)) return { ok: false, error: actionErrorMessage(err) };
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Мөчлөг эхлүүлэхэд алдаа гарлаа." };
  }
}

// ── closeReviewCycle — active → closed (санал өгөх түгжигдэнэ) ──

export async function closeReviewCycle(cycleId: string): Promise<ActionResult> {
  try {
    await requireModule("review360");
    const { session, userId, orgId, scope } = await requireReviewManager();

    const cycle = await loadCycle(cycleId, orgId);
    if (!cycle) return { ok: false, error: "Мөчлөг олдсонгүй." };
    if (!canMutateCycle(cycle, scope, userId)) return { ok: false, error: "Энэ мөчлөгийг хаах эрх байхгүй." };
    const closeCheck = checkCloseCycle(cycle.status);
    if (!closeCheck.ok) return { ok: false, error: closeCheck.error };

    // Q-16 / R360-004: close and expire the unanswered assignments in one transaction
    const expiredCount = await db.transaction(async (tx) => {
      await tx
        .update(reviewCycles)
        .set({ status: "closed", updatedAt: new Date() })
        .where(and(eq(reviewCycles.id, cycleId), eq(reviewCycles.organizationId, orgId), eq(reviewCycles.status, cycle.status)))
        .returning({ id: reviewCycles.id })
        .then(expectTransitioned);
      const expired = await tx
        .update(reviewAssignments)
        .set({ status: "expired" })
        .where(and(
          eq(reviewAssignments.organizationId, orgId),
          eq(reviewAssignments.status, "pending"),
          inArray(
            reviewAssignments.subjectId,
            tx.select({ id: reviewSubjects.id }).from(reviewSubjects).where(eq(reviewSubjects.cycleId, cycleId)),
          ),
        ))
        .returning({ id: reviewAssignments.id });
      return expired.length;
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "review_cycle.closed",
      targetType:     "review_cycle",
      targetId:       cycleId,
      targetLabel:    cycle.title,
      summary:        `"${cycle.title}" 360° мөчлөг хаагдлаа.`,
      metadata:       { expiredAssignments: expiredCount },
    });

    revalidatePath("/evaluations/360");
    revalidatePath(`/evaluations/360/${cycleId}`);
    return { ok: true, data: undefined };
  } catch (err) {
    if (isStaleStateError(err)) return { ok: false, error: actionErrorMessage(err) };
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Мөчлөг хаахад алдаа гарлаа." };
  }
}

// ── getReviewOrgUsers — combobox (subject нэмэх / peer сонгох) ──

export async function getReviewOrgUsers(): Promise<ActionResult<ReviewUserOption[]>> {
  try {
    await requireModule("review360");
    const { orgId } = await requireReviewManager();

    const rows = await withOrg(orgId, (tx) => tx
      .select({
        id:    users.id,
        label: sql<string>`concat(${users.lastName}, ' ', ${users.firstName})`.as("label"),
      })
      .from(users)
      .leftJoin(
        employeeProfiles,
        and(eq(employeeProfiles.userId, users.id), eq(employeeProfiles.organizationId, users.organizationId)),
      )
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true), activeProfileFilter))
      .orderBy(asc(users.lastName), asc(users.firstName)));

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Ажилтны жагсаалт ачаалахад алдаа гарлаа." };
  }
}

// ── getReviewSubjectCandidates — subject нэмэх combobox (scope-оор шүүсэн) ──
// hasManage → бүх идэвхтэй ажилтан; :unit менежер → зөвхөн scope доторх (PRIMARY unit) ажилтан.
// Reviewer сонголтоос ЯЛГААТАЙ — reviewer нь дурын ажилтан, subject нь зөвхөн scope доторх.

export async function getReviewSubjectCandidates(): Promise<ActionResult<ReviewUserOption[]>> {
  try {
    await requireModule("review360");
    const { orgId, scope } = await requireReviewManager();

    const rows = await withOrg(orgId, (tx) => tx
      .select({
        id:    users.id,
        label: sql<string>`concat(${users.lastName}, ' ', ${users.firstName})`.as("label"),
      })
      .from(users)
      .leftJoin(
        employeeProfiles,
        and(eq(employeeProfiles.userId, users.id), eq(employeeProfiles.organizationId, users.organizationId)),
      )
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true), activeProfileFilter))
      .orderBy(asc(users.lastName), asc(users.firstName)));

    if (scope.hasManage) return { ok: true, data: rows };

    const scopedIds = new Set(await filterUsersInScope(rows.map((r) => r.id), scope));
    return { ok: true, data: rows.filter((r) => scopedIds.has(r.id)) };
  } catch {
    return { ok: false, error: "Ажилтны жагсаалт ачаалахад алдаа гарлаа." };
  }
}
