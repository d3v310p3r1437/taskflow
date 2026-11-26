// QUIZ-008 / Q-32: заавал (compliance) тестийн аудитори ДИНАМИК — шинэ ажилтан автоматаар хамрагдана,
// эцсийн хугацаа нь ажилд орсон өдрөөс тоологдоно.
//
// Гишүүнчлэл (нийтлэгдсэн compliance тест бүрт):
//   - audienceType "all"           → org-ийн аль ч идэвхтэй хэрэглэгч;
//   - audience_selection байгаа     → тухайн мөчийн нэгж/албан тушаалын томилгоо эсвэл нэрээр сонгосон;
//   - эсвэл (4.7-оос өмнөх тест)    → quiz_targets snapshot.
//   Аль ч тохиолдолд quiz_targets-д байгаа хүн гишүүн хэвээр (оноосон хүн хасагдахгүй).
// Хугацаа: max(complianceDueAt, ажилд орсон өдөр + grace хоног). Ажилд орсон өдөр = одоогийн
// томилгооны хамгийн эртний appointed_date (дахин ажилд орсон бол шинэ), профайлгүй бол users.created_at.
//
// "use server" биш — server action болж ил гарахгүй.

import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { and, eq, lt, sql } from "drizzle-orm";
import { quizzes, quizTargets, type QuizAudienceSelection } from "@/db/schema/quiz";
import { users, userOrgUnits } from "@/db/schema/users";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { employeeAppointments } from "@/db/schema/employee-employment";

export const DEFAULT_COMPLIANCE_GRACE_DAYS = 14;

export interface ComplianceQuizRow {
  id: string;
  title: string;
  audienceType: string;
  audienceSelection: QuizAudienceSelection | null;
  complianceDueAt: Date | null;
  complianceGraceDays: number | null;
}

export interface UserAudienceFacts {
  unitIds: Set<string>;
  positionIds: Set<string>;
  targetedQuizIds: Set<string>;
  /** ажилд орсон өдөр (UB 00:00) */
  joinedAt: Date;
}

/** Pure: хэрэглэгч тухайн compliance тестийн гишүүн эсэх. */
export function isComplianceMember(userId: string, quiz: ComplianceQuizRow, f: UserAudienceFacts): boolean {
  if (f.targetedQuizIds.has(quiz.id)) return true;
  if (quiz.audienceType === "all") return true;
  const s = quiz.audienceSelection;
  if (!s) return false; // 4.7-оос өмнөх тест — snapshot л
  if (quiz.audienceType === "users") return s.userIds.includes(userId);
  if (quiz.audienceType === "units") return s.unitIds.some((id) => f.unitIds.has(id));
  if (quiz.audienceType === "positions") return s.positionIds.some((id) => f.positionIds.has(id));
  return false;
}

/**
 * Pure: одоогийн ажлын тасралтгүй үеийн эхлэл (= ажилд орсон өдөр). Шилжүүлэх/дэвшүүлэхэд хуучин
 * томилгоо хаагдаж шинэ current үүсдэг тул хамгийн сүүлийн current-аас хойш тасралтгүй (endDate нь
 * дараагийн эхлэлээс 1 өдрөөс илүү зайгүй) үргэлжилсэн томилгоонуудын хамгийн эртнийхийг авна.
 * Дахин ажилд орсон бол завсар үүссэн тул шинэ эхлэл. Огноо "yyyy-MM-dd".
 */
export function employmentRunStart(apps: { appointedDate: string; endDate: string | null; isCurrent: boolean }[]): string | null {
  const current = apps.filter((a) => a.isCurrent);
  if (current.length === 0) return null;
  let start = current.map((a) => a.appointedDate).sort()[0];
  const DAY = 24 * 60 * 60 * 1000;
  const older = apps.filter((a) => !a.isCurrent).sort((a, b) => (a.appointedDate < b.appointedDate ? 1 : -1));
  let changed = true;
  while (changed) {
    changed = false;
    for (const a of older) {
      if (a.appointedDate >= start) continue;
      const end = a.endDate ? Date.parse(a.endDate + "T00:00:00Z") : Infinity;
      if (end >= Date.parse(start + "T00:00:00Z") - DAY) { start = a.appointedDate; changed = true; }
    }
  }
  return start;
}

/** Pure: хэрэглэгч бүрийн эцсийн хугацаа = max(тестийн хугацаа, ажилд орсон өдөр + N хоног). */
export function personalDueAt(quiz: Pick<ComplianceQuizRow, "complianceDueAt" | "complianceGraceDays">, joinedAt: Date): Date | null {
  if (!quiz.complianceDueAt) return null;
  const grace = quiz.complianceGraceDays ?? DEFAULT_COMPLIANCE_GRACE_DAYS;
  const fromJoin = new Date(joinedAt.getTime() + grace * 24 * 60 * 60 * 1000);
  return fromJoin > quiz.complianceDueAt ? fromJoin : quiz.complianceDueAt;
}

async function loadUserFacts(userId: string, orgId: string): Promise<UserAudienceFacts> {
  const [memberships, targets, joined, [u]] = await Promise.all([
    db.select({ unitId: userOrgUnits.orgUnitId, positionId: userOrgUnits.positionId })
      .from(userOrgUnits).where(eq(userOrgUnits.userId, userId)),
    db.select({ quizId: quizTargets.quizId }).from(quizTargets)
      .where(and(eq(quizTargets.userId, userId), eq(quizTargets.organizationId, orgId))),
    withOrg(orgId, (tx) => tx.select({
        appointedDate: sql<string>`${employeeAppointments.appointedDate}::text`,
        endDate: sql<string | null>`${employeeAppointments.endDate}::text`,
        isCurrent: employeeAppointments.isCurrent,
      })
      .from(employeeAppointments)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, employeeAppointments.employeeId))
      .where(and(eq(employeeProfiles.userId, userId), eq(employeeAppointments.organizationId, orgId)))),
    db.select({ createdAt: users.createdAt }).from(users).where(eq(users.id, userId)).limit(1),
  ]);
  const first = employmentRunStart(joined);
  return {
    unitIds: new Set(memberships.map((m) => m.unitId)),
    positionIds: new Set(memberships.map((m) => m.positionId).filter((x): x is string => !!x)),
    targetedQuizIds: new Set(targets.map((t) => t.quizId)),
    // PostgreSQL date → UB өдрийн эхлэл (+08:00)
    joinedAt: first ? new Date(`${first}T00:00:00+08:00`) : (u?.createdAt ?? new Date(0)),
  };
}

export interface UserComplianceQuiz extends ComplianceQuizRow {
  dueAt: Date | null;
}

/**
 * Хэрэглэгчид хамаарах нийтлэгдсэн compliance тестүүд, хувь хүний хугацаатай нь.
 * @param overdueOnly gate-д: хувь хүний хугацаа ≥ тестийн хугацаа тул complianceDueAt < now-оор SQL-д
 *   урьдчилан шүүнэ (хугацаа болоогүй тест л байвал нэмэлт query хийхгүй).
 */
export async function getUserComplianceQuizzes(userId: string, orgId: string, overdueOnly?: Date): Promise<UserComplianceQuiz[]> {
  const quizRows = await db
    .select({
      id: quizzes.id, title: quizzes.title, audienceType: quizzes.audienceType,
      audienceSelection: quizzes.audienceSelection, complianceDueAt: quizzes.complianceDueAt,
      complianceGraceDays: quizzes.complianceGraceDays,
    })
    .from(quizzes)
    .where(and(
      eq(quizzes.organizationId, orgId),
      eq(quizzes.mode, "compliance"),
      eq(quizzes.status, "published"),
      overdueOnly ? lt(quizzes.complianceDueAt, overdueOnly) : undefined,
    ));
  if (quizRows.length === 0) return [];
  const facts = await loadUserFacts(userId, orgId);
  return quizRows
    .filter((q) => isComplianceMember(userId, q, facts))
    .map((q) => ({ ...q, dueAt: personalDueAt(q, facts.joinedAt) }));
}

/** startAttempt-ийн аудитори шалгалт: compliance бол динамик, бусад нь quiz_targets. */
export async function isQuizTakeMember(quizId: string, mode: string, userId: string, orgId: string): Promise<boolean> {
  if (mode === "compliance") {
    return (await getUserComplianceQuizzes(userId, orgId)).some((q) => q.id === quizId);
  }
  const [row] = await db.select({ id: quizTargets.id }).from(quizTargets)
    .where(and(eq(quizTargets.quizId, quizId), eq(quizTargets.userId, userId))).limit(1);
  return !!row;
}

