import { eq, and, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { users, userOrgUnits } from "@/db/schema/users";
import { surveyTargets, type SurveyAudienceType } from "@/db/schema/survey";

// Судалгааны targeting нь ТҮҮХИЙ (unit/position/user) хадгалагдана — snapshot биш.
// Тиймээс "хэн оногдсон"-ыг уншихдаа задлана. quiz.resolveTargetUserIds-ийн урвуу
// (reverse matching) болон нэг чиг (forward resolve) хоёуланг энд төвлөрүүлнэ.

// ── forward: audience/targets → бодит хэрэглэгчийн id-ууд ───────
// Report-ийн нийт target тоо, publish үеийн notify-д ашиглана.
export async function resolveSurveyTargetUserIds(
  orgId: string,
  audienceType: SurveyAudienceType,
  targets: { targetType: string; targetId: string }[],
): Promise<string[]> {
  if (audienceType === "all") {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)));
    return rows.map((r) => r.id);
  }

  const ids = [...new Set(targets.map((t) => t.targetId))];
  if (ids.length === 0) return [];

  if (audienceType === "users") {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        inArray(users.id, ids),
      ));
    return rows.map((r) => r.id);
  }

  const col = audienceType === "units" ? userOrgUnits.orgUnitId : userOrgUnits.positionId;
  const rows = await db
    .selectDistinct({ userId: userOrgUnits.userId })
    .from(userOrgUnits)
    .innerJoin(users, eq(userOrgUnits.userId, users.id))
    .where(and(
      eq(users.organizationId, orgId),
      eq(users.isActive, true),
      inArray(col, ids),
    ));
  return rows.map((r) => r.userId);
}

// ── reverse: хэрэглэгчийн unit/position түлхүүр ─────────────────
export async function getUserTargetKeys(
  userId: string,
  orgId: string,
): Promise<{ unitIds: string[]; positionIds: string[] }> {
  const rows = await db
    .select({ orgUnitId: userOrgUnits.orgUnitId, positionId: userOrgUnits.positionId })
    .from(userOrgUnits)
    .innerJoin(users, eq(userOrgUnits.userId, users.id))
    .where(and(eq(userOrgUnits.userId, userId), eq(users.organizationId, orgId)));

  const unitIds = [...new Set(rows.map((r) => r.orgUnitId))];
  const positionIds = [...new Set(rows.map((r) => r.positionId).filter((p): p is string => !!p))];
  return { unitIds, positionIds };
}

// ── reverse: тухайн хэрэглэгчид оногдсон survey_targets-той survey id-ууд ──
// audienceType='all'-ыг ЭНД оруулахгүй — дуудагч тусад нь нэмнэ (target мөргүй).
export async function getMatchingTargetedSurveyIds(
  userId: string,
  orgId: string,
): Promise<string[]> {
  const { unitIds, positionIds } = await getUserTargetKeys(userId, orgId);

  const conds = [
    and(eq(surveyTargets.targetType, "user"), eq(surveyTargets.targetId, userId)),
    unitIds.length ? and(eq(surveyTargets.targetType, "unit"), inArray(surveyTargets.targetId, unitIds)) : undefined,
    positionIds.length ? and(eq(surveyTargets.targetType, "position"), inArray(surveyTargets.targetId, positionIds)) : undefined,
  ].filter(Boolean);

  const rows = await db
    .selectDistinct({ surveyId: surveyTargets.surveyId })
    .from(surveyTargets)
    .where(and(eq(surveyTargets.organizationId, orgId), or(...conds)));
  return rows.map((r) => r.surveyId);
}

// ── reverse: нэг survey-д тухайн хэрэглэгч оногдсон эсэх ────────
// audienceType='all' бол үргэлж true. Бусад тохиолдолд target тулгана.
export async function isUserTargetedBySurvey(
  surveyId: string,
  audienceType: SurveyAudienceType,
  userId: string,
  orgId: string,
): Promise<boolean> {
  if (audienceType === "all") return true;
  const { unitIds, positionIds } = await getUserTargetKeys(userId, orgId);

  const conds = [
    and(eq(surveyTargets.targetType, "user"), eq(surveyTargets.targetId, userId)),
    unitIds.length ? and(eq(surveyTargets.targetType, "unit"), inArray(surveyTargets.targetId, unitIds)) : undefined,
    positionIds.length ? and(eq(surveyTargets.targetType, "position"), inArray(surveyTargets.targetId, positionIds)) : undefined,
  ].filter(Boolean);

  const [row] = await db
    .select({ one: sql<number>`1` })
    .from(surveyTargets)
    .where(and(
      eq(surveyTargets.surveyId, surveyId),
      eq(surveyTargets.organizationId, orgId),
      or(...conds),
    ))
    .limit(1);
  return !!row;
}
