"use server";

import { eq, and, inArray, asc } from "drizzle-orm";
import { db } from "@/db";
import { closeExpiredSurveys } from "@/lib/survey/auto-close";
import {
  surveys, surveyQuestions, surveyQuestionOptions, surveyResponses, surveyAnswers, surveyTargets,
  type SurveyAudienceType, type SurveyQuestionType,
} from "@/db/schema/survey";
import { users } from "@/db/schema/users";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { type ActionResult } from "./types";
import { resolveSurveyTargetUserIds } from "@/lib/survey/targeting";

// Судалгааны тайлан — эрх: survey:manage (үүсгэгч/админ). Санал цуглуулах хэрэгсэл тул
// гүйцэтгэлийн 3 түвшин биш. АНОНИМААР бол user_id/нэрийг ХЭЗЭЭ Ч буцаахгүй (aggregate л).

export type SurveyReportOption = {
  id: string;
  text: string;
  count: number;
  percentage: number;   // 0–100, тухайн асуултад хариулсан хүнээс
};

export type SurveyReportQuestion = {
  id: string;
  text: string;
  type: SurveyQuestionType;
  isRequired: boolean;
  sortOrder: number;
  likertMinLabel: string | null;
  likertMaxLabel: string | null;
  respondentCount: number;   // тухайн асуултад хариулсан (distinct) хүн
  // single/multiple
  options: SurveyReportOption[];
  // likert
  likertAverage: number | null;
  likertDistribution: { value: number; count: number }[];
  // text — anonymous бол respondentName үргэлж null
  textAnswers: { text: string; respondentName: string | null }[];
};

export type SurveyReportData = {
  id: string;
  title: string;
  description: string | null;
  isAnonymous: boolean;
  status: string;
  createdAt: Date;
  closesAt: Date | null;
  totalTargets: number;
  respondedCount: number;
  participationPct: number;   // 0–100
  /** SURV-002 / Q-48: нэргүй судалгаанд хариулагч доод босгоос цөөн бол дүнг нууна. */
  belowAnonThreshold: boolean;
  anonThreshold: number;
  questions: SurveyReportQuestion[];
};

/** Q-48: нэргүй судалгааны тайлангийн доод босго (цөөн хариулагчтай үед хүнийг таних эрсдэл). */
const SURVEY_ANON_MIN_RESPONSES = 5;

/** Fisher–Yates — нэргүй судалгааны текст хариултыг хариулагчийн дарааллаар холбогдохооргүй холино. */
function shuffled<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const roundOne = (n: number): number => Math.round(n * 10) / 10;

export async function getSurveyReport(surveyId: string): Promise<ActionResult<SurveyReportData>> {
  try {
    await requirePermission("survey:manage");
    const orgId = await getSessionOrgId();
    await closeExpiredSurveys(orgId); // SURV-003 lazy auto-close

    const [survey] = await db
      .select()
      .from(surveys)
      .where(and(eq(surveys.id, surveyId), eq(surveys.organizationId, orgId)))
      .limit(1);
    if (!survey) return { ok: false, error: "Судалгаа олдсонгүй." };

    // Асуултууд + сонголтууд
    const qRows = await db
      .select()
      .from(surveyQuestions)
      .where(and(eq(surveyQuestions.surveyId, surveyId), eq(surveyQuestions.organizationId, orgId)))
      .orderBy(asc(surveyQuestions.sortOrder));
    const qIds = qRows.map((q) => q.id);

    const optRows = qIds.length
      ? await db
          .select()
          .from(surveyQuestionOptions)
          .where(and(inArray(surveyQuestionOptions.questionId, qIds), eq(surveyQuestionOptions.organizationId, orgId)))
          .orderBy(asc(surveyQuestionOptions.sortOrder))
      : [];
    const optByQ = new Map<string, { id: string; text: string }[]>();
    for (const o of optRows) {
      if (!optByQ.has(o.questionId)) optByQ.set(o.questionId, []);
      optByQ.get(o.questionId)!.push({ id: o.id, text: o.text });
    }

    // Оролцоо: нийт target (forward resolve) + өгсөн тоо
    const targetRows = await db
      .select({ targetType: surveyTargets.targetType, targetId: surveyTargets.targetId })
      .from(surveyTargets)
      .where(and(eq(surveyTargets.surveyId, surveyId), eq(surveyTargets.organizationId, orgId)));
    const targetUserIds = await resolveSurveyTargetUserIds(
      orgId, survey.audienceType as SurveyAudienceType, targetRows,
    );
    const totalTargets = targetUserIds.length;

    // Хариултууд (response + answers) — scale бага тул түүхий татаж JS-д aggregate.
    const respRows = await db
      .select({ id: surveyResponses.id, userId: surveyResponses.userId })
      .from(surveyResponses)
      .where(and(eq(surveyResponses.surveyId, surveyId), eq(surveyResponses.organizationId, orgId)));
    const respondedCount = respRows.length;
    const belowAnonThreshold = survey.isAnonymous && respondedCount < SURVEY_ANON_MIN_RESPONSES;

    // Нэр — ЗӨВХӨН anonymous биш үед татна (anonymous бол хэзээ ч задлахгүй)
    const nameByResponse = new Map<string, string>();
    if (!survey.isAnonymous && respRows.length > 0) {
      const userIds = [...new Set(respRows.map((r) => r.userId))];
      const uRows = await db
        .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
        .from(users)
        .where(and(eq(users.organizationId, orgId), inArray(users.id, userIds)));
      const nameByUser = new Map(uRows.map((u) => [u.id, `${u.lastName} ${u.firstName}`.trim()]));
      for (const r of respRows) nameByResponse.set(r.id, nameByUser.get(r.userId) ?? "Ажилтан");
    }

    // Босгоос доош бол хариултыг огт татахгүй (клиент рүү ч, тоо хэлбэрээр ч очихгүй).
    const answerRows = respRows.length && qIds.length && !belowAnonThreshold
      ? await db
          .select({
            responseId:     surveyAnswers.responseId,
            questionId:     surveyAnswers.questionId,
            answerOptionId: surveyAnswers.answerOptionId,
            answerText:     surveyAnswers.answerText,
            answerLikert:   surveyAnswers.answerLikert,
          })
          .from(surveyAnswers)
          .where(and(inArray(surveyAnswers.questionId, qIds), eq(surveyAnswers.organizationId, orgId)))
      : [];

    // Асуулт бүрээр бүлэглэх
    const answersByQ = new Map<string, typeof answerRows>();
    for (const a of answerRows) {
      if (!answersByQ.has(a.questionId)) answersByQ.set(a.questionId, []);
      answersByQ.get(a.questionId)!.push(a);
    }

    const questions: SurveyReportQuestion[] = qRows.map((q) => {
      const type = q.type as SurveyQuestionType;
      const rawAnswers = answersByQ.get(q.id) ?? [];
      // SURV-002: нэргүй судалгаанд асуулт тус бүрт мөн босго (заавал биш асуултад 1–2 хүн л хариулсан бол).
      const rawCount = new Set(rawAnswers.map((a) => a.responseId)).size;
      const qAnswers = survey.isAnonymous && rawCount < SURVEY_ANON_MIN_RESPONSES ? [] : rawAnswers;
      const respondentCount = new Set(qAnswers.map((a) => a.responseId)).size;

      let options: SurveyReportOption[] = [];
      let likertAverage: number | null = null;
      let likertDistribution: { value: number; count: number }[] = [];
      let textAnswers: { text: string; respondentName: string | null }[] = [];

      if (type === "single" || type === "multiple") {
        const counts = new Map<string, number>();
        for (const a of qAnswers) {
          if (a.answerOptionId) counts.set(a.answerOptionId, (counts.get(a.answerOptionId) ?? 0) + 1);
        }
        options = (optByQ.get(q.id) ?? []).map((o) => {
          const c = counts.get(o.id) ?? 0;
          return {
            id:         o.id,
            text:       o.text,
            count:      c,
            percentage: respondentCount > 0 ? Math.round((c / respondentCount) * 100) : 0,
          };
        });
      } else if (type === "likert") {
        const points = q.likertPoints ?? 5;
        const dist = new Map<number, number>();
        let sum = 0, n = 0;
        for (const a of qAnswers) {
          if (a.answerLikert != null) {
            dist.set(a.answerLikert, (dist.get(a.answerLikert) ?? 0) + 1);
            sum += a.answerLikert; n += 1;
          }
        }
        likertAverage = n > 0 ? roundOne(sum / n) : null;
        likertDistribution = Array.from({ length: points }, (_, i) => ({
          value: i + 1,
          count: dist.get(i + 1) ?? 0,
        }));
      } else {
        // text — anonymous бол нэргүй
        const texts = qAnswers
          .filter((a) => a.answerText != null && a.answerText.trim().length > 0)
          .map((a) => ({
            text:           a.answerText!.trim(),
            respondentName: survey.isAnonymous ? null : (nameByResponse.get(a.responseId) ?? null),
          }));
        textAnswers = survey.isAnonymous ? shuffled(texts) : texts;
      }

      return {
        id:                 q.id,
        text:               q.text,
        type,
        isRequired:         q.isRequired,
        sortOrder:          q.sortOrder,
        likertMinLabel:     q.likertMinLabel,
        likertMaxLabel:     q.likertMaxLabel,
        respondentCount,
        options,
        likertAverage,
        likertDistribution,
        textAnswers,
      };
    });

    return {
      ok: true,
      data: {
        id:               survey.id,
        title:            survey.title,
        description:      survey.description,
        isAnonymous:      survey.isAnonymous,
        status:           survey.status,
        createdAt:        survey.createdAt,
        closesAt:         survey.closesAt,
        totalTargets,
        respondedCount,
        // min(100) — хариулсны дараа нэгжээс гарсан хүн зөрүү үүсгэж болзошгүй.
        participationPct: totalTargets > 0 ? Math.min(100, Math.round((respondedCount / totalTargets) * 100)) : 0,
        belowAnonThreshold,
        anonThreshold:    SURVEY_ANON_MIN_RESPONSES,
        questions,
      },
    };
  } catch {
    return { ok: false, error: "Тайлан авахад алдаа гарлаа." };
  }
}
