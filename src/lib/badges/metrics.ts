/**
 * Server-only цолны метрик тооцоо (BATCH, lifetime).
 *
 * ⚠️ KPI-аас ЯЛГАА: энд period шүүлт БАЙХГҮЙ — бүх цагийн нийлбэр.
 * buildUsersMetricResolver хэв маягаар query тоо хэрэглэгчийн тооноос ХАМААРАХГҮЙ.
 */
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { and, eq, inArray, sql, isNull } from "drizzle-orm";
import { employeeAppointments } from "@/db/schema/employee-employment";
import { quizAttempts, quizzes } from "@/db/schema/quiz";
import { briefingAcknowledgments } from "@/db/schema/briefings";
import { kudosRecipients, feedPosts } from "@/db/schema/feed";
import { serviceRequests } from "@/db/schema/service-requests";
import { surveyResponses } from "@/db/schema/survey";
import { reviewAssignments } from "@/db/schema/review360";
import type { BadgeAutoMetric } from "./metric-defs";

// ── employeeId-аар холбогдох метрик (tenure, position, new_member) ──

type TenureStat = { years: number; days: number };

// Байгууллагад анх орсон огноо = is_internal ажлын түүхийн start_date БОЛОН бүх
// томилгооны appointed_date-ийн ХАМГИЙН ЭРТ нь (ажил эрхлэлт хуудасны orgService
// эх сурвалжтай ижил — calcServiceDuration). Зөвхөн is_internal-аар шүүвэл томилгоогоор
// л бүртгэгдсэн ажилтнууд алгасагдана.
async function getTenureBatch(orgId: string, employeeIds: string[]): Promise<Map<string, TenureStat>> {
  const map = new Map<string, TenureStat>();
  if (employeeIds.length === 0) return map;
  const idList = sql.join(employeeIds.map((id) => sql`${id}`), sql`, `);
  const rows = await withOrg(orgId, (tx) => tx.execute(sql`
    SELECT t.employee_id::text AS employee_id,
           DATE_PART('year', AGE(CURRENT_DATE, MIN(t.d)))::int AS years,
           (CURRENT_DATE - MIN(t.d))::int AS days
    FROM (
      SELECT employee_id, start_date::date AS d
      FROM employment_history
      WHERE organization_id = ${orgId} AND is_internal = true AND employee_id IN (${idList})
      UNION ALL
      SELECT employee_id, appointed_date::date AS d
      FROM employee_appointments
      WHERE organization_id = ${orgId} AND employee_id IN (${idList})
    ) t
    GROUP BY t.employee_id
  `));
  for (const r of rows as unknown as { employee_id: string; years: number; days: number }[]) {
    map.set(r.employee_id, { years: r.years ?? 0, days: r.days ?? 0 });
  }
  return map;
}

async function getPositionYearsBatch(orgId: string, employeeIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (employeeIds.length === 0) return map;
  const rows = await withOrg(orgId, (tx) => tx
    .select({
      employeeId: employeeAppointments.employeeId,
      years: sql<number>`DATE_PART('year', AGE(CURRENT_DATE, MIN(${employeeAppointments.appointedDate})::date))::int`,
    })
    .from(employeeAppointments)
    .where(
      and(
        eq(employeeAppointments.organizationId, orgId),
        eq(employeeAppointments.isCurrent, true),
        inArray(employeeAppointments.employeeId, employeeIds),
      ),
    )
    .groupBy(employeeAppointments.employeeId));
  for (const r of rows) map.set(r.employeeId, r.years ?? 0);
  return map;
}

// ── userId-аар холбогдох count метрикүүд ───────────────────────

async function getQuizPassedBatch(orgId: string, userIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (userIds.length === 0) return map;
  const rows = await db
    .select({
      userId: quizAttempts.userId,
      cnt:    sql<number>`COUNT(DISTINCT ${quizAttempts.quizId})::int`,
    })
    .from(quizAttempts)
    .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
    .where(
      and(
        eq(quizAttempts.organizationId, orgId),
        eq(quizAttempts.passed, true),
        inArray(quizzes.mode, ["standard", "compliance"]),
        inArray(quizAttempts.userId, userIds),
      ),
    )
    .groupBy(quizAttempts.userId);
  for (const r of rows) map.set(r.userId, r.cnt ?? 0);
  return map;
}

async function getBriefingAckBatch(orgId: string, userIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (userIds.length === 0) return map;
  const rows = await db
    .select({ userId: briefingAcknowledgments.userId, cnt: sql<number>`COUNT(*)::int` })
    .from(briefingAcknowledgments)
    .where(and(eq(briefingAcknowledgments.organizationId, orgId), inArray(briefingAcknowledgments.userId, userIds)))
    .groupBy(briefingAcknowledgments.userId);
  for (const r of rows) map.set(r.userId, r.cnt ?? 0);
  return map;
}

async function getKudosReceivedBatch(orgId: string, userIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (userIds.length === 0) return map;
  const rows = await db
    .select({ userId: kudosRecipients.userId, cnt: sql<number>`COUNT(*)::int` })
    .from(kudosRecipients)
    // BADGE-002 / Q-18: a deleted kudos post no longer counts (same as kudos_given)
    .innerJoin(feedPosts, and(eq(feedPosts.id, kudosRecipients.postId), isNull(feedPosts.deletedAt)))
    .where(and(eq(kudosRecipients.organizationId, orgId), inArray(kudosRecipients.userId, userIds)))
    .groupBy(kudosRecipients.userId);
  for (const r of rows) map.set(r.userId, r.cnt ?? 0);
  return map;
}

async function getKudosGivenBatch(orgId: string, userIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (userIds.length === 0) return map;
  const rows = await db
    .select({ userId: feedPosts.authorId, cnt: sql<number>`COUNT(*)::int` })
    .from(feedPosts)
    .where(
      and(
        eq(feedPosts.organizationId, orgId),
        eq(feedPosts.type, "kudos"),
        isNull(feedPosts.deletedAt),
        inArray(feedPosts.authorId, userIds),
      ),
    )
    .groupBy(feedPosts.authorId);
  for (const r of rows) if (r.userId) map.set(r.userId, r.cnt ?? 0);
  return map;
}

async function getServiceCompletedBatch(orgId: string, userIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (userIds.length === 0) return map;
  const rows = await db
    .select({ userId: serviceRequests.assigneeId, cnt: sql<number>`COUNT(*)::int` })
    .from(serviceRequests)
    .where(
      and(
        eq(serviceRequests.organizationId, orgId),
        eq(serviceRequests.status, "completed"),
        inArray(serviceRequests.assigneeId, userIds),
      ),
    )
    .groupBy(serviceRequests.assigneeId);
  for (const r of rows) map.set(r.userId, r.cnt ?? 0);
  return map;
}

// survey_responses + review_assignments(submitted) НИЙЛБЭР
async function getSurveyReviewBatch(orgId: string, userIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (userIds.length === 0) return map;

  const [surveyRows, reviewRows] = await Promise.all([
    db
      .select({ userId: surveyResponses.userId, cnt: sql<number>`COUNT(*)::int` })
      .from(surveyResponses)
      .where(and(eq(surveyResponses.organizationId, orgId), inArray(surveyResponses.userId, userIds)))
      .groupBy(surveyResponses.userId),
    db
      .select({ userId: reviewAssignments.reviewerUserId, cnt: sql<number>`COUNT(*)::int` })
      .from(reviewAssignments)
      .where(
        and(
          eq(reviewAssignments.organizationId, orgId),
          eq(reviewAssignments.status, "submitted"),
          inArray(reviewAssignments.reviewerUserId, userIds),
        ),
      )
      .groupBy(reviewAssignments.reviewerUserId),
  ]);

  for (const r of surveyRows) map.set(r.userId, (map.get(r.userId) ?? 0) + (r.cnt ?? 0));
  for (const r of reviewRows) map.set(r.userId, (map.get(r.userId) ?? 0) + (r.cnt ?? 0));
  return map;
}

// ── Batch resolver ────────────────────────────────────────────
// Query тоо = хэрэгтэй эх сурвалж, хэрэглэгчийн тооноос ХАМААРАХГҮЙ.
// count метрик → 0 (босго≥1 тул tier олгохгүй). tenure/position/new_member
// → өгөгдөлгүй бол null (fail-safe: цол олгохгүй).

export type BadgeMetricCtx = {
  orgId: string;
  userIds: string[];
  employeeIdByUser: Map<string, string | null>;
};

export async function buildUsersMetricResolver(
  ctx: BadgeMetricCtx,
  needed: Set<BadgeAutoMetric>,
): Promise<(userId: string, metric: string) => number | null> {
  const { orgId, userIds, employeeIdByUser } = ctx;

  const needTenure  = needed.has("tenure_years") || needed.has("new_member");
  const needPos     = needed.has("position_years");
  const needQuiz    = needed.has("quiz_passed_count");
  const needBrief   = needed.has("briefing_ack_count");
  const needKrecv   = needed.has("kudos_received");
  const needKgiven  = needed.has("kudos_given");
  const needService = needed.has("service_completed");
  const needSurvey  = needed.has("survey_review_count");

  const employeeIds =
    needTenure || needPos
      ? [...new Set([...employeeIdByUser.values()].filter((x): x is string => x != null))]
      : [];

  const [tenureMap, posMap, quizMap, briefMap, krecvMap, kgivenMap, serviceMap, surveyMap] =
    await Promise.all([
      needTenure  ? getTenureBatch(orgId, employeeIds)                                                : Promise.resolve(new Map<string, TenureStat>()),
      needPos     ? getPositionYearsBatch(orgId, employeeIds)                                         : Promise.resolve(new Map<string, number>()),
      needQuiz    ? getQuizPassedBatch(orgId, userIds)                                                : Promise.resolve(new Map<string, number>()),
      needBrief   ? getBriefingAckBatch(orgId, userIds)                                                : Promise.resolve(new Map<string, number>()),
      needKrecv   ? getKudosReceivedBatch(orgId, userIds)                                              : Promise.resolve(new Map<string, number>()),
      needKgiven  ? getKudosGivenBatch(orgId, userIds)                                                : Promise.resolve(new Map<string, number>()),
      needService ? getServiceCompletedBatch(orgId, userIds)                                          : Promise.resolve(new Map<string, number>()),
      needSurvey  ? getSurveyReviewBatch(orgId, userIds)                                              : Promise.resolve(new Map<string, number>()),
    ]);

  return (userId, metric) => {
    switch (metric) {
      case "tenure_years": {
        const emp = employeeIdByUser.get(userId) ?? null;
        if (!emp) return null;
        const t = tenureMap.get(emp);
        return t ? t.years : null;
      }
      case "new_member": {
        const emp = employeeIdByUser.get(userId) ?? null;
        if (!emp) return null;
        const t = tenureMap.get(emp);
        if (!t) return null;
        return t.days >= 30 ? 1 : null;
      }
      case "position_years": {
        const emp = employeeIdByUser.get(userId) ?? null;
        if (!emp) return null;
        return posMap.get(emp) ?? null;
      }
      case "quiz_passed_count":   return quizMap.get(userId) ?? 0;
      case "briefing_ack_count":  return briefMap.get(userId) ?? 0;
      case "kudos_received":      return krecvMap.get(userId) ?? 0;
      case "kudos_given":         return kgivenMap.get(userId) ?? 0;
      case "service_completed":   return serviceMap.get(userId) ?? 0;
      case "survey_review_count": return surveyMap.get(userId) ?? 0;
      default: return null;
    }
  };
}
