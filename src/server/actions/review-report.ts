"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  reviewCycles, reviewSubjects, reviewAssignments, reviewCompetencies,
  reviewAnswers, reviewComments,
  REVIEW_SCORE_MAX,
  REVIEW_RELATIONSHIP,
  type ReviewCycleStatus, type ReviewRelationship,
} from "@/db/schema/review360";
import { users } from "@/db/schema/users";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { isGroupHidden, isTextGateMet, checkResultVisible, effectiveMinResponses, isCompetencyGroupHidden } from "@/lib/review/gates";
import { resolveReviewScope, isSubjectInScope } from "@/lib/review/scope";
import { type ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

// ══════════════════════════════════════════════════════════════
// 360° ANONYMOUS ТАЙЛАН — ИТГЭЛИЙН ҮНДЭС.
//   • reviewer_user_id-г ХЭЗЭЭ Ч буцаахгүй (query түвшинд зөвхөн aggregate).
//   • peer/report бүлэг: submitted тоо < minResponses → бүлгийг НУУНА (нэр таахаас сэргийлэх).
//   • self (1) ба manager нь босгонд хамаарахгүй — нэр аль хэдийн мэдэгддэг (нууц биш).
//   • Нээлттэй текст: нийт non-self submitted < minResponses → бүрэн НУУНА.
//   • Зөрүү (blind spot): "бусад" = self-ээс бусад БҮХ submitted (бүлгийн босго үл хамааран,
//     нэгтгэсэн дундаж тодорхой бүлгийг илчлэхгүй); гэвч нийт non-self < босго бол зөрүү нуух.
// ══════════════════════════════════════════════════════════════

// ── Public types ───────────────────────────────────────────────

export type ReviewGroupScore = {
  avg:    number | null;   // null → хариулт алга / нуусан
  count:  number;          // submitted үнэлэгчийн тоо (нуусан бол UI тоо харуулахгүй)
  hidden: boolean;         // босго давуулаагүй (peer/report л)
};

export type ReviewCompetencyResult = {
  competencyId: string;
  name:         string;
  self:         number | null;
  manager:      ReviewGroupScore;
  peer:         ReviewGroupScore;
  report:       ReviewGroupScore;
  othersAvg:    number | null;   // self-ээс бусад нэгтгэсэн дундаж (босго давсан үед)
  gap:          number | null;   // self − othersAvg (эерэг = өөрийгөө өндөр үнэлсэн)
};

export type ReviewGroupProgress = {
  relationship: ReviewRelationship;
  assigned:     number;
  submitted:    number;
  hidden:       boolean;         // peer/report + submitted < minResponses
};

export type ReviewResultData = {
  subjectId:     string;
  subjectName:   string;
  cycleTitle:    string;
  cycleStatus:   ReviewCycleStatus;
  periodStart:   string;
  periodEnd:     string;
  minResponses:  number;
  scoreMax:      number;
  isSelfView:    boolean;         // subject өөрөө үзэж байгаа эсэх (UI тайлбар)
  competencies:  ReviewCompetencyResult[];
  // Ахиц: self-view-д зөвхөн НИЙТ (бүлгээр тоо задлахгүй — цөөн бол хэн өгснийг таах эрсдэл).
  // review:manage-д л бүлгээр дэлгэрэнгүй.
  totalAssigned:  number;         // self-ээс бусад томилогдсон үнэлэгч
  totalSubmitted: number;         // self-ээс бусад өгсөн
  progress:      ReviewGroupProgress[];   // ЗӨВХӨН !isSelfView (self-view = [])
  // Нээлттэй текст
  textVisible:      boolean;      // non-self босго давсан эсэх
  ownStrengths:     string | null;
  ownImprovements:  string | null;
  strengths:        string[];     // нэргүй non-self жагсаалт
  improvements:     string[];
};

const roundOne = (n: number): number => Math.round(n * 10) / 10;
const avg = (xs: number[]): number | null => (xs.length ? roundOne(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

// ── getReviewResult ────────────────────────────────────────────

export async function getReviewResult(subjectId: string): Promise<ActionResult<ReviewResultData>> {
  try {
    await requireModule("review360");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    // Subject + cycle
    const [subject] = await db
      .select({
        subjectId:     reviewSubjects.id,
        subjectUserId: reviewSubjects.subjectUserId,
        subjectLast:   users.lastName,
        subjectFirst:  users.firstName,
        cycleTitle:    reviewCycles.title,
        cycleStatus:   reviewCycles.status,
        periodStart:   reviewCycles.periodStart,
        periodEnd:     reviewCycles.periodEnd,
        minResponses:  reviewCycles.minResponses,
      })
      .from(reviewSubjects)
      .innerJoin(reviewCycles, eq(reviewSubjects.cycleId, reviewCycles.id))
      .innerJoin(users, eq(reviewSubjects.subjectUserId, users.id))
      .where(and(eq(reviewSubjects.id, subjectId), eq(reviewSubjects.organizationId, orgId)))
      .limit(1);
    if (!subject) return { ok: false, error: "Үр дүн олдсонгүй." };

    // ЭРХ: subject өөрөө ЭСВЭЛ scope доторх (super-admin / review:manage → бүгд;
    // review:manage:unit → subject-ийн PRIMARY unit нь менежерийн scope-д багтвал).
    // Scope шалгалт нь review-cycles.ts-тэй нэг helper (@/lib/review/scope) — drift байхгүй.
    // isSelfView=false тул :unit менежер review:manage-тай ижил aggregate харагдац авна
    // (reviewer_user_id, min_responses босго, нуусан бүлэг хасалт — БҮГД хэвээр).
    const isSelfView = session.user.id === subject.subjectUserId;
    if (!isSelfView) {
      const scope = await resolveReviewScope(session.user.id, orgId);
      if (!(await isSubjectInScope(subject.subjectUserId, scope))) {
        return { ok: false, error: "Энэ үр дүнг үзэх эрх байхгүй." };
      }
    }

    // R360-001: no results (for anyone) until the cycle is closed.
    const visible = checkResultVisible(subject.cycleStatus);
    if (!visible.ok) return visible;

    // R360-003: never below 3, even for cycles created with 2
    const minResponses = effectiveMinResponses(subject.minResponses);

    // Ур чадвар (нэр/эрэмбэ) — идэвхтэй + хариулттай хуучин ур чадварыг багтаах
    const compRows = await db
      .select({
        id:        reviewCompetencies.id,
        name:      reviewCompetencies.name,
        isActive:  reviewCompetencies.isActive,
        sortOrder: reviewCompetencies.sortOrder,
      })
      .from(reviewCompetencies)
      .where(eq(reviewCompetencies.organizationId, orgId))
      .orderBy(asc(reviewCompetencies.sortOrder), asc(reviewCompetencies.name));

    // Assignment-ууд: relationship + status (reviewer_user_id-г ТАТАХГҮЙ — задрал сэргийлэх)
    const asgnRows = await db
      .select({
        id:           reviewAssignments.id,
        relationship: reviewAssignments.relationship,
        status:       reviewAssignments.status,
      })
      .from(reviewAssignments)
      .where(and(eq(reviewAssignments.subjectId, subjectId), eq(reviewAssignments.organizationId, orgId)));

    const relByAssignment = new Map(asgnRows.map((a) => [a.id, a.relationship as ReviewRelationship]));
    const submittedIds    = asgnRows.filter((a) => a.status === "submitted").map((a) => a.id);

    // Бүлэг бүрийн assigned / submitted тоо (ахиц + босго)
    const assignedByRel  = new Map<ReviewRelationship, number>();
    const submittedByRel = new Map<ReviewRelationship, number>();
    for (const a of asgnRows) {
      const rel = a.relationship as ReviewRelationship;
      assignedByRel.set(rel, (assignedByRel.get(rel) ?? 0) + 1);
      if (a.status === "submitted") submittedByRel.set(rel, (submittedByRel.get(rel) ?? 0) + 1);
    }
    const subCount = (rel: ReviewRelationship) => submittedByRel.get(rel) ?? 0;
    // peer/report л босготой; self/manager нээлттэй (нэр мэдэгддэг).
    const isHidden = (rel: ReviewRelationship) => isGroupHidden(rel, subCount(rel), minResponses);

    const totalNonSelfSubmitted =
      subCount("manager") + subCount("peer") + subCount("report");
    const textGateMet = isTextGateMet({ manager: subCount("manager"), peer: subCount("peer"), report: subCount("report") }, minResponses);

    // Answers (зөвхөн submitted assignment-ууд) — assignmentId→relationship-аар бүлэглэнэ
    const answerRows = submittedIds.length
      ? await db
          .select({
            assignmentId: reviewAnswers.assignmentId,
            competencyId: reviewAnswers.competencyId,
            score:        reviewAnswers.score,
          })
          .from(reviewAnswers)
          .where(and(inArray(reviewAnswers.assignmentId, submittedIds), eq(reviewAnswers.organizationId, orgId)))
      : [];

    // competencyId → relationship → score[]
    const byComp = new Map<string, Map<ReviewRelationship, number[]>>();
    for (const ans of answerRows) {
      const rel = relByAssignment.get(ans.assignmentId);
      if (!rel) continue;
      let relMap = byComp.get(ans.competencyId);
      if (!relMap) { relMap = new Map(); byComp.set(ans.competencyId, relMap); }
      const arr = relMap.get(rel) ?? [];
      arr.push(ans.score);
      relMap.set(rel, arr);
    }

    // Хариулттай ур чадвар эсвэл идэвхтэй ур чадварыг л харуулна
    const visibleComps = compRows.filter((c) => c.isActive || byComp.has(c.id));

    const competencies: ReviewCompetencyResult[] = visibleComps.map((c) => {
      const relMap = byComp.get(c.id) ?? new Map<ReviewRelationship, number[]>();
      const selfScores    = relMap.get("self") ?? [];
      const managerScores = relMap.get("manager") ?? [];
      const peerScores    = relMap.get("peer") ?? [];
      const reportScores  = relMap.get("report") ?? [];

      const self = selfScores.length ? roundOne(selfScores[0]) : null;

      // count-г self-view-д 0 болгоно — эс тэгвээс subject payload (Network)-оос бүлгийн
      // submitted тоог гаргах ба энэ нь progress[]-ийг хоослож нуусан мэдээлэл (задрал).
      // review:manage-д л жинхэнэ тоо буцаана. UI count-г рендэрлэдэггүй тул аюулгүй.
      const grpCount = (n: number) => (isSelfView ? 0 : n);
      const managerG: ReviewGroupScore = { avg: avg(managerScores), count: grpCount(managerScores.length), hidden: false };
      // R360-006: also per competency — a competency added mid-cycle has fewer answers than "submitted"
      const peerHidden   = isCompetencyGroupHidden("peer", isHidden("peer"), peerScores.length, minResponses);
      const reportHidden = isCompetencyGroupHidden("report", isHidden("report"), reportScores.length, minResponses);
      const peerG: ReviewGroupScore = {
        avg: peerHidden ? null : avg(peerScores), count: grpCount(peerScores.length), hidden: peerHidden,
      };
      const reportG: ReviewGroupScore = {
        avg: reportHidden ? null : avg(reportScores), count: grpCount(reportScores.length), hidden: reportHidden,
      };

      // "бусад" = self-ээс бусад дундаж (blind spot). НУУСАН бүлгийг (peer/report босго
      // хүрээгүй) пулд ОРУУЛАХГҮЙ — эс тэгвээс бүлгийн submitted тоо + удирдлагын дунджаас
      // нуусан бүлгийн дунджийг математикаар гаргаж авах боломжтой (нэр таах эрсдэл).
      // (R360-003: hidden groups are excluded above, so no extra gate is needed.)
      const othersScores = [
        ...managerScores,
        ...(peerHidden ? [] : peerScores),
        ...(reportHidden ? [] : reportScores),
      ];
      // hidden groups are already excluded, so the remaining pool reveals no anonymous score
      const othersAvg = othersScores.length > 0 ? avg(othersScores) : null;
      const gap = self != null && othersAvg != null ? roundOne(self - othersAvg) : null;

      return {
        competencyId: c.id,
        name:         c.name,
        self,
        manager:      managerG,
        peer:         peerG,
        report:       reportG,
        othersAvg,
        gap,
      };
    });

    // Ахиц. Нийт (self-ээс бусад) — хэнд ч аюулгүй. Бүлгээр задаргаа нь ЗӨВХӨН review:manage-д
    // (self-view-д бүлгийн цөөн тоо → хэн өгснийг таах эрсдэл).
    const nonSelfRels = REVIEW_RELATIONSHIP.filter((rel) => rel !== "self");
    const totalAssigned = nonSelfRels.reduce((s, rel) => s + (assignedByRel.get(rel) ?? 0), 0);
    const totalSubmitted = totalNonSelfSubmitted;

    const progress: ReviewGroupProgress[] = isSelfView
      ? []
      : nonSelfRels.map((rel) => ({
          relationship: rel,
          assigned:     assignedByRel.get(rel) ?? 0,
          submitted:    subCount(rel),
          hidden:       isHidden(rel),
        }));

    // Нээлттэй текст
    let ownStrengths: string | null = null;
    let ownImprovements: string | null = null;
    const strengths: string[] = [];
    const improvements: string[] = [];

    if (submittedIds.length) {
      const commentRows = await db
        .select({
          assignmentId: reviewComments.assignmentId,
          strengths:    reviewComments.strengths,
          improvements: reviewComments.improvements,
        })
        .from(reviewComments)
        .where(and(inArray(reviewComments.assignmentId, submittedIds), eq(reviewComments.organizationId, orgId)));

      for (const cm of commentRows) {
        const rel = relByAssignment.get(cm.assignmentId);
        if (!rel) continue;
        const s = cm.strengths?.trim();
        const im = cm.improvements?.trim();
        if (rel === "self") {
          if (s) ownStrengths = s;
          if (im) ownImprovements = im;
        } else if (rel === "manager" || ((rel === "peer" || rel === "report") && !isHidden(rel))) {
          // R360-003: an anonymous group's text only when THAT group reached the threshold;
          // the manager is named (Q-15), so the manager's text needs no threshold.
          if (s) strengths.push(s);
          if (im) improvements.push(im);
        }
      }
    }

    return {
      ok: true,
      data: {
        subjectId:       subject.subjectId,
        subjectName:     `${subject.subjectLast} ${subject.subjectFirst}`.trim(),
        cycleTitle:      subject.cycleTitle,
        cycleStatus:     subject.cycleStatus as ReviewCycleStatus,
        periodStart:     subject.periodStart,
        periodEnd:       subject.periodEnd,
        minResponses,
        scoreMax:        REVIEW_SCORE_MAX,
        isSelfView,
        competencies,
        totalAssigned,
        totalSubmitted,
        progress,
        textVisible:     textGateMet || subCount("manager") > 0,
        ownStrengths,
        ownImprovements,
        strengths,
        improvements,
      },
    };
  } catch {
    return { ok: false, error: "Үр дүн ачаалахад алдаа гарлаа." };
  }
}
