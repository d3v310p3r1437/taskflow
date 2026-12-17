"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  reviewCycles, reviewSubjects, reviewAssignments, reviewCompetencies,
  reviewAnswers, reviewComments,
  REVIEW_SCORE_MIN, REVIEW_SCORE_MAX,
  type ReviewRelationship,
} from "@/db/schema/review360";
import { users } from "@/db/schema/users";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { checkAnswersComplete } from "@/lib/review/gates";
import { reviewSubmitSchema, type ReviewSubmitInput } from "@/lib/validators/review";
import { type ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

// 360° санал өгөх — эрх нь "assignment эзэмшигч" (reviewer = session). Тусдаа permission
// БИШ (бүх ажилтан өөрт томилогдсон saналаа өгнө). GATE: reviewer_user_id === session.

// ── Public types ───────────────────────────────────────────────

export type MyReviewItem = {
  assignmentId:  string;
  subjectName:   string;
  relationship:  ReviewRelationship;
  status:        string;          // pending | submitted
  cycleTitle:    string;
  periodStart:   string;
  periodEnd:     string;
};

export type ReviewFormCompetency = {
  id:          string;
  name:        string;
  description: string | null;
  score:       number | null;     // миний өмнөх оноо (засах бол)
};

export type ReviewForm = {
  assignmentId:  string;
  subjectName:   string;
  relationship:  ReviewRelationship;
  status:        string;
  cycleTitle:    string;
  scoreMin:      number;
  scoreMax:      number;
  competencies:  ReviewFormCompetency[];
  strengths:     string | null;   // миний өмнөх текст
  improvements:  string | null;
};

// ── getMyReviewAssignments — надад ирсэн (active мөчлөг) ───────

export async function getMyReviewAssignments(): Promise<ActionResult<MyReviewItem[]>> {
  try {
    await requireModule("review360");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const rows = await db
      .select({
        assignmentId: reviewAssignments.id,
        relationship: reviewAssignments.relationship,
        status:       reviewAssignments.status,
        subjectLast:  users.lastName,
        subjectFirst: users.firstName,
        cycleTitle:   reviewCycles.title,
        periodStart:  reviewCycles.periodStart,
        periodEnd:    reviewCycles.periodEnd,
      })
      .from(reviewAssignments)
      .innerJoin(reviewSubjects, eq(reviewAssignments.subjectId, reviewSubjects.id))
      .innerJoin(reviewCycles, eq(reviewSubjects.cycleId, reviewCycles.id))
      .innerJoin(users, eq(reviewSubjects.subjectUserId, users.id))
      .where(and(
        eq(reviewAssignments.reviewerUserId, userId),
        eq(reviewAssignments.organizationId, orgId),
        eq(reviewCycles.status, "active"),
      ))
      .orderBy(asc(reviewAssignments.status), asc(users.lastName), asc(users.firstName));

    return {
      ok: true,
      data: rows.map((r) => ({
        assignmentId: r.assignmentId,
        subjectName:  `${r.subjectLast} ${r.subjectFirst}`.trim(),
        relationship: r.relationship as ReviewRelationship,
        status:       r.status,
        cycleTitle:   r.cycleTitle,
        periodStart:  r.periodStart,
        periodEnd:    r.periodEnd,
      })),
    };
  } catch {
    return { ok: false, error: "Саналын даалгавар ачаалахад алдаа гарлаа." };
  }
}

// ── getMyReviewResults — R360-007: my own results (closed cycles only, Q-16) ──

export type MyReviewResultItem = {
  subjectId:   string;
  cycleTitle:  string;
  periodStart: string;
  periodEnd:   string;
};

export async function getMyReviewResults(): Promise<ActionResult<MyReviewResultItem[]>> {
  try {
    await requireModule("review360");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const rows = await db
      .select({
        subjectId:   reviewSubjects.id,
        cycleTitle:  reviewCycles.title,
        periodStart: reviewCycles.periodStart,
        periodEnd:   reviewCycles.periodEnd,
      })
      .from(reviewSubjects)
      .innerJoin(reviewCycles, eq(reviewSubjects.cycleId, reviewCycles.id))
      .where(and(
        eq(reviewSubjects.subjectUserId, session.user.id),
        eq(reviewSubjects.organizationId, orgId),
        eq(reviewCycles.status, "closed"),
      ))
      .orderBy(desc(reviewCycles.periodEnd));
    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Үр дүн ачаалахад алдаа гарлаа." };
  }
}

// ── loadAssignmentForReviewer — GATE (reviewer = session, active) ──
// Буруу assignment / өөр хүнийх / active биш бол null (санамсаргүй задрал сэргийлэх).

async function loadAssignmentForReviewer(assignmentId: string, userId: string, orgId: string) {
  const [row] = await db
    .select({
      assignmentId: reviewAssignments.id,
      relationship: reviewAssignments.relationship,
      status:       reviewAssignments.status,
      subjectLast:  users.lastName,
      subjectFirst: users.firstName,
      cycleTitle:   reviewCycles.title,
      cycleStatus:  reviewCycles.status,
    })
    .from(reviewAssignments)
    .innerJoin(reviewSubjects, eq(reviewAssignments.subjectId, reviewSubjects.id))
    .innerJoin(reviewCycles, eq(reviewSubjects.cycleId, reviewCycles.id))
    .innerJoin(users, eq(reviewSubjects.subjectUserId, users.id))
    .where(and(
      eq(reviewAssignments.id, assignmentId),
      eq(reviewAssignments.reviewerUserId, userId),
      eq(reviewAssignments.organizationId, orgId),
    ))
    .limit(1);
  return row ?? null;
}

// ── getReviewForm — санал өгөх маягт (GATE) ────────────────────

export async function getReviewForm(assignmentId: string): Promise<ActionResult<ReviewForm>> {
  try {
    await requireModule("review360");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const a = await loadAssignmentForReviewer(assignmentId, session.user.id, orgId);
    if (!a) return { ok: false, error: "Даалгавар олдсонгүй." };
    if (a.cycleStatus !== "active") {
      return { ok: false, error: "Мөчлөг идэвхтэй биш тул санал өгөх боломжгүй." };
    }

    // Идэвхтэй ур чадвар (санал өгөх шатлал энэ жагсаалтаар тодорхойлогдоно)
    const comps = await db
      .select({
        id:          reviewCompetencies.id,
        name:        reviewCompetencies.name,
        description: reviewCompetencies.description,
      })
      .from(reviewCompetencies)
      .where(and(eq(reviewCompetencies.organizationId, orgId), eq(reviewCompetencies.isActive, true)))
      .orderBy(asc(reviewCompetencies.sortOrder), asc(reviewCompetencies.name));

    // Миний өмнөх оноо/текст (засах бол урьдчилан бөглөх)
    const [prevAnswers, prevComment] = await Promise.all([
      db
        .select({ competencyId: reviewAnswers.competencyId, score: reviewAnswers.score })
        .from(reviewAnswers)
        .where(and(eq(reviewAnswers.assignmentId, assignmentId), eq(reviewAnswers.organizationId, orgId))),
      db
        .select({ strengths: reviewComments.strengths, improvements: reviewComments.improvements })
        .from(reviewComments)
        .where(and(eq(reviewComments.assignmentId, assignmentId), eq(reviewComments.organizationId, orgId)))
        .limit(1),
    ]);
    const scoreByComp = new Map(prevAnswers.map((p) => [p.competencyId, p.score]));

    return {
      ok: true,
      data: {
        assignmentId: a.assignmentId,
        subjectName:  `${a.subjectLast} ${a.subjectFirst}`.trim(),
        relationship: a.relationship as ReviewRelationship,
        status:       a.status,
        cycleTitle:   a.cycleTitle,
        scoreMin:     REVIEW_SCORE_MIN,
        scoreMax:     REVIEW_SCORE_MAX,
        competencies: comps.map((c) => ({
          id:          c.id,
          name:        c.name,
          description: c.description,
          score:       scoreByComp.get(c.id) ?? null,
        })),
        strengths:    prevComment[0]?.strengths ?? null,
        improvements: prevComment[0]?.improvements ?? null,
      },
    };
  } catch {
    return { ok: false, error: "Маягт ачаалахад алдаа гарлаа." };
  }
}

// ── submitReview — санал хадгалах (GATE + бүрэн байдал) ─────────
// Мөчлөг active бол дахин засаж болно (survey submitResponse хэв маяг). closed → түгжинэ.

export async function submitReview(
  assignmentId: string,
  input: ReviewSubmitInput,
): Promise<ActionResult> {
  try {
    await requireModule("review360");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const now     = new Date();

    const parsed = reviewSubmitSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу." };

    const a = await loadAssignmentForReviewer(assignmentId, session.user.id, orgId);
    if (!a) return { ok: false, error: "Даалгавар олдсонгүй." };
    if (a.cycleStatus !== "active") {
      return { ok: false, error: "Мөчлөг идэвхтэй биш тул санал хадгалах боломжгүй." };
    }

    // Идэвхтэй ур чадвар — бүгдэд оноо шаардана, competencyId ижил org мөн эсэх шалгана.
    const comps = await db
      .select({ id: reviewCompetencies.id })
      .from(reviewCompetencies)
      .where(and(eq(reviewCompetencies.organizationId, orgId), eq(reviewCompetencies.isActive, true)));
    if (comps.length === 0) return { ok: false, error: "Идэвхтэй ур чадвар алга." };

    const activeIds  = new Set(comps.map((c) => c.id));
    const scoreByComp = new Map<string, number>();
    for (const ans of parsed.data.answers) {
      // Идэвхтэй биш / өөр org-ийн ур чадварыг хаяна (сүүлийнх нь давхардвал шинэчилнэ).
      if (activeIds.has(ans.competencyId)) scoreByComp.set(ans.competencyId, ans.score);
    }

    // Бүх идэвхтэй ур чадварт оноо өгсөн байх ёстой.
    const complete = checkAnswersComplete(activeIds, scoreByComp, REVIEW_SCORE_MIN, REVIEW_SCORE_MAX);
    if (!complete.ok) return { ok: false, error: complete.error };

    const strengths    = parsed.data.strengths?.trim() || null;
    const improvements = parsed.data.improvements?.trim() || null;

    const written = await db.transaction(async (tx) => {
      // R360-005: the cycle must still be active at write time (a concurrent close wins)
      const [cycleRow] = await tx
        .select({ status: reviewCycles.status })
        .from(reviewCycles)
        .innerJoin(reviewSubjects, eq(reviewSubjects.cycleId, reviewCycles.id))
        .innerJoin(reviewAssignments, eq(reviewAssignments.subjectId, reviewSubjects.id))
        .where(and(eq(reviewAssignments.id, assignmentId), eq(reviewAssignments.organizationId, orgId)))
        .for("share", { of: reviewCycles });
      if (cycleRow?.status !== "active") return false;

      // answers — устгаад дахин бичих (upsert)
      await tx.delete(reviewAnswers).where(eq(reviewAnswers.assignmentId, assignmentId));
      await tx.insert(reviewAnswers).values(
        [...scoreByComp.entries()].map(([competencyId, score]) => ({
          assignmentId,
          organizationId: orgId,
          competencyId,
          score,
        })),
      );

      // comment — upsert (assignment тус бүр нэг мөр)
      await tx
        .insert(reviewComments)
        .values({ assignmentId, organizationId: orgId, strengths, improvements })
        .onConflictDoUpdate({
          target: reviewComments.assignmentId,
          set:    { strengths, improvements, updatedAt: now },
        });

      await tx
        .update(reviewAssignments)
        .set({ status: "submitted" })
        .where(and(eq(reviewAssignments.id, assignmentId), eq(reviewAssignments.organizationId, orgId)));
      return true;
    });
    if (!written) return { ok: false, error: "Мөчлөг идэвхтэй биш тул санал хадгалах боломжгүй." };

    revalidatePath("/evaluations/360/my");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Санал хадгалахад алдаа гарлаа." };
  }
}
