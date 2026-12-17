"use server";

import { revalidatePath } from "next/cache";
import { eq, and, inArray, asc, desc } from "drizzle-orm";
import { db } from "@/db";
import { closeExpiredSurveys } from "@/lib/survey/auto-close";
import {
  surveys, surveyQuestions, surveyQuestionOptions, surveyResponses, surveyAnswers,
  type SurveyAudienceType, type SurveyQuestionType,
} from "@/db/schema/survey";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { type ActionResult } from "./types";
import {
  surveyResponseInputSchema, type SurveyResponseInput,
} from "@/lib/validators/survey-response";
import {
  getMatchingTargetedSurveyIds, isUserTargetedBySurvey,
} from "@/lib/survey/targeting";
import { windowState } from "@/lib/survey/window";
import { requireModule } from "@/lib/modules/state";

// ── Public types ───────────────────────────────────────────────

export type MySurveyItem = {
  id: string;
  title: string;
  description: string | null;
  isAnonymous: boolean;
  isMandatory: boolean;
  opensAt: Date | null;
  closesAt: Date | null;
  questionCount: number;
  responded: boolean;
  respondedAt: Date | null;
  windowOpen: boolean;       // одоо opens/closes хооронд
  notStarted: boolean;       // opens_at ирээгүй
  closed: boolean;           // closes_at хэтэрсэн
};

export type SurveyResponseQuestion = {
  id: string;
  text: string;
  type: SurveyQuestionType;
  isRequired: boolean;
  sortOrder: number;
  likertPoints: number | null;
  likertMinLabel: string | null;
  likertMaxLabel: string | null;
  options: { id: string; text: string; sortOrder: number }[];
  // Миний өмнөх хариулт (засах бол урьдчилан бөглөх)
  answerOptionIds: string[];
  answerText: string | null;
  answerLikert: number | null;
};

export type SurveyForResponse = {
  id: string;
  title: string;
  description: string | null;
  isAnonymous: boolean;
  isMandatory: boolean;
  opensAt: Date | null;
  closesAt: Date | null;
  alreadyResponded: boolean;
  questions: SurveyResponseQuestion[];
};

// ── getMySurveys ───────────────────────────────────────────────

export async function getMySurveys(): Promise<ActionResult<MySurveyItem[]>> {
  try {
    await requireModule("surveys");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    await closeExpiredSurveys(orgId); // SURV-003 lazy auto-close
    const userId  = session.user.id;
    const now     = new Date();

    // 'all' судалгаа + миний target-той судалгаа
    const [allRows, targetedIds] = await Promise.all([
      db
        .select({ id: surveys.id })
        .from(surveys)
        .where(and(
          eq(surveys.organizationId, orgId),
          eq(surveys.status, "published"),
          eq(surveys.audienceType, "all"),
        )),
      getMatchingTargetedSurveyIds(userId, orgId),
    ]);

    const ids = [...new Set([...allRows.map((r) => r.id), ...targetedIds])];
    if (ids.length === 0) return { ok: true, data: [] };

    const rows = await db
      .select()
      .from(surveys)
      .where(and(
        eq(surveys.organizationId, orgId),
        eq(surveys.status, "published"),
        inArray(surveys.id, ids),
      ))
      .orderBy(desc(surveys.createdAt));

    if (rows.length === 0) return { ok: true, data: [] };

    const surveyIds = rows.map((r) => r.id);

    // Асуултын тоо + миний хариултууд
    const [qRows, myResponses] = await Promise.all([
      db
        .select({ surveyId: surveyQuestions.surveyId, id: surveyQuestions.id })
        .from(surveyQuestions)
        .where(inArray(surveyQuestions.surveyId, surveyIds)),
      db
        .select({ surveyId: surveyResponses.surveyId, submittedAt: surveyResponses.submittedAt })
        .from(surveyResponses)
        .where(and(
          inArray(surveyResponses.surveyId, surveyIds),
          eq(surveyResponses.userId, userId),
          eq(surveyResponses.organizationId, orgId),
        )),
    ]);

    const qCount = new Map<string, number>();
    for (const q of qRows) qCount.set(q.surveyId, (qCount.get(q.surveyId) ?? 0) + 1);
    const respMap = new Map(myResponses.map((r) => [r.surveyId, r.submittedAt]));

    return {
      ok: true,
      data: rows.map((s) => {
        const ws = windowState(s.opensAt, s.closesAt, now);
        return {
          id:            s.id,
          title:         s.title,
          description:   s.description,
          isAnonymous:   s.isAnonymous,
          isMandatory:   s.isMandatory,
          opensAt:       s.opensAt,
          closesAt:      s.closesAt,
          questionCount: qCount.get(s.id) ?? 0,
          responded:     respMap.has(s.id),
          respondedAt:   respMap.get(s.id) ?? null,
          windowOpen:    ws.windowOpen,
          notStarted:    ws.notStarted,
          closed:        ws.closed,
        };
      }),
    };
  } catch {
    return { ok: false, error: "Судалгаанууд татахад алдаа гарлаа." };
  }
}

// ── getSurveyForResponse ───────────────────────────────────────

export async function getSurveyForResponse(surveyId: string): Promise<ActionResult<SurveyForResponse>> {
  try {
    await requireModule("surveys");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    await closeExpiredSurveys(orgId); // SURV-003 lazy auto-close
    const userId  = session.user.id;
    const now     = new Date();

    const [survey] = await db
      .select()
      .from(surveys)
      .where(and(eq(surveys.id, surveyId), eq(surveys.organizationId, orgId)))
      .limit(1);
    if (!survey) return { ok: false, error: "Судалгаа олдсонгүй." };
    if (survey.status !== "published") return { ok: false, error: "Судалгаа нээлттэй биш байна." };

    // Targeting шалгах (оногдоогүй бол өгөх боломжгүй)
    const targeted = await isUserTargetedBySurvey(
      surveyId, survey.audienceType as SurveyAudienceType, userId, orgId,
    );
    if (!targeted) return { ok: false, error: "Энэ судалгаа танд оногдоогүй байна." };

    const ws = windowState(survey.opensAt, survey.closesAt, now);
    if (ws.notStarted) return { ok: false, error: "Судалгаа эхлэх хугацаа болоогүй байна." };
    if (ws.closed)     return { ok: false, error: "Судалгааны хугацаа дууссан байна." };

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
    const optByQ = new Map<string, { id: string; text: string; sortOrder: number }[]>();
    for (const o of optRows) {
      if (!optByQ.has(o.questionId)) optByQ.set(o.questionId, []);
      optByQ.get(o.questionId)!.push({ id: o.id, text: o.text, sortOrder: o.sortOrder });
    }

    // Миний өмнөх хариулт (засах бол)
    const [existing] = await db
      .select({ id: surveyResponses.id })
      .from(surveyResponses)
      .where(and(
        eq(surveyResponses.surveyId, surveyId),
        eq(surveyResponses.userId, userId),
        eq(surveyResponses.organizationId, orgId),
      ))
      .limit(1);

    const prevByQ = new Map<string, { optionIds: string[]; text: string | null; likert: number | null }>();
    if (existing) {
      const aRows = await db
        .select()
        .from(surveyAnswers)
        .where(and(eq(surveyAnswers.responseId, existing.id), eq(surveyAnswers.organizationId, orgId)));
      for (const a of aRows) {
        const cur = prevByQ.get(a.questionId) ?? { optionIds: [], text: null, likert: null };
        if (a.answerOptionId) cur.optionIds.push(a.answerOptionId);
        if (a.answerText != null) cur.text = a.answerText;
        if (a.answerLikert != null) cur.likert = a.answerLikert;
        prevByQ.set(a.questionId, cur);
      }
    }

    return {
      ok: true,
      data: {
        id:               survey.id,
        title:            survey.title,
        description:      survey.description,
        isAnonymous:      survey.isAnonymous,
        isMandatory:      survey.isMandatory,
        opensAt:          survey.opensAt,
        closesAt:         survey.closesAt,
        alreadyResponded: !!existing,
        questions: qRows.map((q) => {
          const prev = prevByQ.get(q.id);
          return {
            id:              q.id,
            text:            q.text,
            type:            q.type as SurveyQuestionType,
            isRequired:      q.isRequired,
            sortOrder:       q.sortOrder,
            likertPoints:    q.likertPoints,
            likertMinLabel:  q.likertMinLabel,
            likertMaxLabel:  q.likertMaxLabel,
            options:         optByQ.get(q.id) ?? [],
            answerOptionIds: prev?.optionIds ?? [],
            answerText:      prev?.text ?? null,
            answerLikert:    prev?.likert ?? null,
          };
        }),
      },
    };
  } catch {
    return { ok: false, error: "Судалгаа татахад алдаа гарлаа." };
  }
}

// ── submitResponse ─────────────────────────────────────────────
// Нэг хүн нэг хариулт (UNIQUE). Байвал ШИНЭЧЛЭХ (closes_at-аас өмнө). Хугацаа/targeting/
// is_required-г СЕРВЕР дахин шалгана.

export async function submitResponse(
  surveyId: string,
  input: SurveyResponseInput,
): Promise<ActionResult> {
  try {
    await requireModule("surveys");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;
    const now     = new Date();

    const parsed = surveyResponseInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу." };

    const [survey] = await db
      .select()
      .from(surveys)
      .where(and(eq(surveys.id, surveyId), eq(surveys.organizationId, orgId)))
      .limit(1);
    if (!survey) return { ok: false, error: "Судалгаа олдсонгүй." };
    if (survey.status !== "published") return { ok: false, error: "Судалгаа нээлттэй биш байна." };

    // Targeting (оногдоогүй бол өгөхгүй)
    const targeted = await isUserTargetedBySurvey(
      surveyId, survey.audienceType as SurveyAudienceType, userId, orgId,
    );
    if (!targeted) return { ok: false, error: "Энэ судалгаа танд оногдоогүй байна." };

    // Хугацаа (СЕРВЕР) — closes_at хэтэрсэн бол өгөх/засах хаана
    const ws = windowState(survey.opensAt, survey.closesAt, now);
    if (ws.notStarted) return { ok: false, error: "Судалгаа эхлэх хугацаа болоогүй байна." };
    if (ws.closed)     return { ok: false, error: "Судалгааны хугацаа дууссан тул хариулт хадгалах боломжгүй." };

    // Асуултууд + хүчинтэй сонголтууд
    const qRows = await db
      .select()
      .from(surveyQuestions)
      .where(and(eq(surveyQuestions.surveyId, surveyId), eq(surveyQuestions.organizationId, orgId)));
    if (qRows.length === 0) return { ok: false, error: "Судалгаанд асуулт алга." };

    const qIds = qRows.map((q) => q.id);
    const optRows = await db
      .select({ id: surveyQuestionOptions.id, questionId: surveyQuestionOptions.questionId })
      .from(surveyQuestionOptions)
      .where(and(inArray(surveyQuestionOptions.questionId, qIds), eq(surveyQuestionOptions.organizationId, orgId)));
    const validOptByQ = new Map<string, Set<string>>();
    for (const o of optRows) {
      if (!validOptByQ.has(o.questionId)) validOptByQ.set(o.questionId, new Set());
      validOptByQ.get(o.questionId)!.add(o.id);
    }

    const answerByQ = new Map(parsed.data.answers.map((a) => [a.questionId, a]));

    // Хариулт бүрийг асуултын төрлөөр баталгаажуулж, insert мөр болгоно
    type AnswerRow = {
      questionId: string;
      answerOptionId: string | null;
      answerText: string | null;
      answerLikert: number | null;
    };
    const rowsToInsert: AnswerRow[] = [];

    for (const q of qRows) {
      const a = answerByQ.get(q.id);
      const type = q.type as SurveyQuestionType;
      const validOpts = validOptByQ.get(q.id) ?? new Set<string>();

      if (type === "single") {
        const chosen = (a?.optionIds ?? []).filter((id) => validOpts.has(id));
        if (chosen.length === 0) {
          if (q.isRequired) return { ok: false, error: "Заавал асуултууд бүрэн бөглөгдөөгүй байна." };
          continue;
        }
        rowsToInsert.push({ questionId: q.id, answerOptionId: chosen[0], answerText: null, answerLikert: null });
      } else if (type === "multiple") {
        const chosen = [...new Set((a?.optionIds ?? []).filter((id) => validOpts.has(id)))];
        if (chosen.length === 0) {
          if (q.isRequired) return { ok: false, error: "Заавал асуултууд бүрэн бөглөгдөөгүй байна." };
          continue;
        }
        for (const optId of chosen) {
          rowsToInsert.push({ questionId: q.id, answerOptionId: optId, answerText: null, answerLikert: null });
        }
      } else if (type === "likert") {
        const max = q.likertPoints ?? 5;
        const v = a?.likert;
        if (v == null || v < 1 || v > max) {
          if (q.isRequired) return { ok: false, error: "Заавал асуултууд бүрэн бөглөгдөөгүй байна." };
          continue;
        }
        rowsToInsert.push({ questionId: q.id, answerOptionId: null, answerText: null, answerLikert: v });
      } else {
        // text
        const txt = (a?.text ?? "").trim();
        if (txt.length === 0) {
          if (q.isRequired) return { ok: false, error: "Заавал асуултууд бүрэн бөглөгдөөгүй байна." };
          continue;
        }
        rowsToInsert.push({ questionId: q.id, answerOptionId: null, answerText: txt, answerLikert: null });
      }
    }

    // Upsert транзакц: response олох/үүсгэх → хуучин answers устгах → шинэ answers бичих
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: surveyResponses.id })
        .from(surveyResponses)
        .where(and(
          eq(surveyResponses.surveyId, surveyId),
          eq(surveyResponses.userId, userId),
          eq(surveyResponses.organizationId, orgId),
        ))
        .limit(1);

      let responseId: string;
      if (existing) {
        responseId = existing.id;
        await tx
          .update(surveyResponses)
          .set({ submittedAt: now, updatedAt: now })
          .where(eq(surveyResponses.id, responseId));
        await tx.delete(surveyAnswers).where(eq(surveyAnswers.responseId, responseId));
      } else {
        const [created] = await tx
          .insert(surveyResponses)
          .values({ surveyId, organizationId: orgId, userId, submittedAt: now, updatedAt: now })
          .returning({ id: surveyResponses.id });
        responseId = created.id;
      }

      if (rowsToInsert.length > 0) {
        await tx.insert(surveyAnswers).values(
          rowsToInsert.map((r) => ({
            responseId,
            organizationId: orgId,
            questionId:     r.questionId,
            answerOptionId: r.answerOptionId,
            answerText:     r.answerText,
            answerLikert:   r.answerLikert,
          })),
        );
      }
    });

    revalidatePath("/surveys");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хариулт хадгалахад алдаа гарлаа." };
  }
}
