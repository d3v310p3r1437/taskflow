"use server";

import { revalidatePath } from "next/cache";
import { eq, and, desc, asc, sql, inArray } from "drizzle-orm";
import { db } from "@/db";
import { closeExpiredSurveys } from "@/lib/survey/auto-close";
import {
  surveys, surveyQuestions, surveyQuestionOptions, surveyTargets,
  type SurveyAudienceType, type SurveyQuestionType, type SurveyTargetType,
} from "@/db/schema/survey";
import { users } from "@/db/schema/users";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { resolveSurveyTargetUserIds } from "@/lib/survey/targeting";
import { publishSurveyStatusError, closeSurveyStatusError } from "@/lib/survey/transitions";
import { zodFieldErrors, type ActionResult } from "./types";
import { surveyFormSchema, type SurveyFormInput } from "@/lib/validators/survey";
import { STALE_STATE_MESSAGE } from "@/lib/state-guard";

// ── Public types ───────────────────────────────────────────────

export type SurveyListItem = {
  id: string;
  title: string;
  description: string | null;
  audienceType: SurveyAudienceType;
  isAnonymous: boolean;
  isMandatory: boolean;
  opensAt: Date | null;
  closesAt: Date | null;
  status: string;
  createdAt: Date;
  questionCount: number;
  targetCount: number;
};

export type SurveyDetailQuestion = {
  id: string;
  text: string;
  type: SurveyQuestionType;
  isRequired: boolean;
  sortOrder: number;
  likertPoints: number | null;
  likertMinLabel: string | null;
  likertMaxLabel: string | null;
  options: { id: string; text: string; sortOrder: number }[];
};

export type SurveyDetail = {
  id: string;
  title: string;
  description: string | null;
  audienceType: SurveyAudienceType;
  isAnonymous: boolean;
  isMandatory: boolean;
  opensAt: Date | null;
  closesAt: Date | null;
  status: string;
  createdAt: Date;
  targets: { targetType: SurveyTargetType; targetId: string }[];
  questions: SurveyDetailQuestion[];
};

export type SurveyTargetOption = { id: string; label: string };

// ── Helpers ────────────────────────────────────────────────────

function toDate(v: string | undefined): Date | null {
  return v && v.length > 0 ? new Date(v) : null;
}

// Targeting-ийг server талд баталгаажуулна: төрлийг audienceType-аас ГАРГАЖ (client-ийн
// мөр бүрийн type-д итгэхгүй), тухайн org-д харьяалагдах unit/position/user id-г л үлдээнэ.
// Cross-tenant target шургуулахаас сэргийлнэ (quiz.resolveTargetUserIds-ийн хэв маяг).
async function resolveSurveyTargets(
  orgId: string,
  audienceType: SurveyAudienceType,
  targets: { type: SurveyTargetType; id: string }[],
): Promise<{ targetType: SurveyTargetType; targetId: string }[]> {
  if (audienceType === "all") return [];
  const ids = [...new Set(targets.map((t) => t.id))];
  if (ids.length === 0) return [];

  const { orgUnits, positions } = await import("@/db/schema/organizations");

  if (audienceType === "units") {
    const rows = await db
      .select({ id: orgUnits.id })
      .from(orgUnits)
      .where(and(eq(orgUnits.organizationId, orgId), inArray(orgUnits.id, ids)));
    return rows.map((r) => ({ targetType: "unit" as const, targetId: r.id }));
  }
  if (audienceType === "positions") {
    const rows = await db
      .select({ id: positions.id })
      .from(positions)
      .where(and(eq(positions.organizationId, orgId), inArray(positions.id, ids)));
    return rows.map((r) => ({ targetType: "position" as const, targetId: r.id }));
  }
  // users
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.organizationId, orgId), inArray(users.id, ids)));
  return rows.map((r) => ({ targetType: "user" as const, targetId: r.id }));
}

// ── createSurvey ───────────────────────────────────────────────

export async function createSurvey(input: SurveyFormInput): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("survey:manage");
    const orgId   = await getSessionOrgId();
    const parsed  = surveyFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const d = parsed.data;

    // Targeting-ийг org-оор баталгаажуулна (cross-tenant сэргийлнэ)
    const resolvedTargets = await resolveSurveyTargets(orgId, d.audienceType, d.targets);
    if (d.audienceType !== "all" && resolvedTargets.length === 0) {
      return { ok: false, error: "Зорилтот хүрээ буруу байна. Байгууллагадаа хамаарах сонголт хийнэ үү." };
    }

    const surveyId = await db.transaction(async (tx) => {
      const [s] = await tx
        .insert(surveys)
        .values({
          organizationId: orgId,
          title:          d.title,
          description:    d.description || null,
          audienceType:   d.audienceType,
          isAnonymous:    d.isAnonymous,
          isMandatory:    d.isMandatory,
          opensAt:        toDate(d.opensAt),
          closesAt:       toDate(d.closesAt),
          status:         "draft",
          createdBy:      session.user.id,
        })
        .returning({ id: surveys.id });

      // Questions + options
      for (const [qi, q] of d.questions.entries()) {
        const [insertedQ] = await tx
          .insert(surveyQuestions)
          .values({
            surveyId:       s.id,
            organizationId: orgId,
            text:           q.text,
            type:           q.type,
            isRequired:     q.isRequired,
            sortOrder:      qi,
            likertPoints:   q.type === "likert" ? (q.likertPoints ?? null) : null,
            likertMinLabel: q.type === "likert" ? (q.likertMinLabel || null) : null,
            likertMaxLabel: q.type === "likert" ? (q.likertMaxLabel || null) : null,
          })
          .returning({ id: surveyQuestions.id });

        if ((q.type === "single" || q.type === "multiple") && q.options.length > 0) {
          await tx.insert(surveyQuestionOptions).values(
            q.options.map((o, oi) => ({
              questionId:     insertedQ.id,
              organizationId: orgId,
              text:           o.text,
              sortOrder:      oi,
            })),
          );
        }
      }

      // Targeting — org-оор баталгаажсан түүхий сонголт (all бол мөр байхгүй)
      if (resolvedTargets.length > 0) {
        await tx.insert(surveyTargets).values(
          resolvedTargets.map((t) => ({
            surveyId:       s.id,
            organizationId: orgId,
            targetType:     t.targetType,
            targetId:       t.targetId,
          })),
        );
      }

      return s.id;
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "survey.created",
      targetType:     "survey",
      targetId:       surveyId,
      targetLabel:    d.title,
      summary:        `"${d.title}" судалгаа үүслээ.`,
    });

    revalidatePath("/surveys/manage");
    return { ok: true, data: { id: surveyId } };
  } catch {
    return { ok: false, error: "Судалгаа үүсгэхэд алдаа гарлаа." };
  }
}

// ── getSurveyForEdit ───────────────────────────────────────────

export type SurveyEditData = {
  id: string;
  title: string;
  description: string;
  audienceType: SurveyAudienceType;
  targets: { type: SurveyTargetType; id: string }[];
  isAnonymous: boolean;
  isMandatory: boolean;
  opensAt: string;   // "yyyy-MM-ddTHH:mm"
  closesAt: string;
  questions: {
    text: string;
    type: SurveyQuestionType;
    isRequired: boolean;
    options: { text: string }[];
    likertPoints?: number;
    likertMinLabel: string;
    likertMaxLabel: string;
  }[];
};

function toDatetimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function loadSurveyDetail(id: string, orgId: string): Promise<SurveyDetail | null> {
  const [survey] = await db
    .select()
    .from(surveys)
    .where(and(eq(surveys.id, id), eq(surveys.organizationId, orgId)))
    .limit(1);
  if (!survey) return null;

  const [qRows, tRows] = await Promise.all([
    db
      .select()
      .from(surveyQuestions)
      .where(and(eq(surveyQuestions.surveyId, id), eq(surveyQuestions.organizationId, orgId)))
      .orderBy(asc(surveyQuestions.sortOrder)),
    db
      .select({ targetType: surveyTargets.targetType, targetId: surveyTargets.targetId })
      .from(surveyTargets)
      .where(and(eq(surveyTargets.surveyId, id), eq(surveyTargets.organizationId, orgId))),
  ]);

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

  return {
    id:           survey.id,
    title:        survey.title,
    description:  survey.description,
    audienceType: survey.audienceType as SurveyAudienceType,
    isAnonymous:  survey.isAnonymous,
    isMandatory:  survey.isMandatory,
    opensAt:      survey.opensAt,
    closesAt:     survey.closesAt,
    status:       survey.status,
    createdAt:    survey.createdAt,
    targets:      tRows.map((t) => ({ targetType: t.targetType as SurveyTargetType, targetId: t.targetId })),
    questions:    qRows.map((q) => ({
      id:             q.id,
      text:           q.text,
      type:           q.type as SurveyQuestionType,
      isRequired:     q.isRequired,
      sortOrder:      q.sortOrder,
      likertPoints:   q.likertPoints,
      likertMinLabel: q.likertMinLabel,
      likertMaxLabel: q.likertMaxLabel,
      options:        optByQ.get(q.id) ?? [],
    })),
  };
}

export async function getSurveyForEdit(id: string): Promise<ActionResult<SurveyEditData>> {
  try {
    await requirePermission("survey:manage");
    const orgId = await getSessionOrgId();

    const detail = await loadSurveyDetail(id, orgId);
    if (!detail) return { ok: false, error: "Судалгаа олдсонгүй." };
    if (detail.status !== "draft") return { ok: false, error: "Зөвхөн ноорог судалгааг засах боломжтой." };

    return {
      ok: true,
      data: {
        id:           detail.id,
        title:        detail.title,
        description:  detail.description ?? "",
        audienceType: detail.audienceType,
        targets:      detail.targets.map((t) => ({ type: t.targetType, id: t.targetId })),
        isAnonymous:  detail.isAnonymous,
        isMandatory:  detail.isMandatory,
        opensAt:      detail.opensAt ? toDatetimeLocal(detail.opensAt) : "",
        closesAt:     detail.closesAt ? toDatetimeLocal(detail.closesAt) : "",
        questions:    detail.questions.map((q) => ({
          text:           q.text,
          type:           q.type,
          isRequired:     q.isRequired,
          options:        q.options.map((o) => ({ text: o.text })),
          likertPoints:   q.likertPoints ?? undefined,
          likertMinLabel: q.likertMinLabel ?? "",
          likertMaxLabel: q.likertMaxLabel ?? "",
        })),
      },
    };
  } catch {
    return { ok: false, error: "Судалгаа татахад алдаа гарлаа." };
  }
}

// ── updateSurvey (draft only) ──────────────────────────────────

export async function updateSurvey(id: string, input: SurveyFormInput): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("survey:manage");
    const orgId   = await getSessionOrgId();

    const [existing] = await db
      .select({ id: surveys.id, status: surveys.status })
      .from(surveys)
      .where(and(eq(surveys.id, id), eq(surveys.organizationId, orgId)))
      .limit(1);
    if (!existing) return { ok: false, error: "Судалгаа олдсонгүй." };
    if (existing.status !== "draft") return { ok: false, error: "Зөвхөн ноорог судалгааг засах боломжтой." };

    const parsed = surveyFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const d = parsed.data;

    // Targeting-ийг org-оор баталгаажуулна (cross-tenant сэргийлнэ)
    const resolvedTargets = await resolveSurveyTargets(orgId, d.audienceType, d.targets);
    if (d.audienceType !== "all" && resolvedTargets.length === 0) {
      return { ok: false, error: "Зорилтот хүрээ буруу байна. Байгууллагадаа хамаарах сонголт хийнэ үү." };
    }

    await db.transaction(async (tx) => {
      await tx
        .update(surveys)
        .set({
          title:        d.title,
          description:  d.description || null,
          audienceType: d.audienceType,
          isAnonymous:  d.isAnonymous,
          isMandatory:  d.isMandatory,
          opensAt:      toDate(d.opensAt),
          closesAt:     toDate(d.closesAt),
          updatedAt:    new Date(),
        })
        .where(and(eq(surveys.id, id), eq(surveys.organizationId, orgId)));

      // Replace questions (+ cascade options) and targets
      await tx.delete(surveyQuestions).where(eq(surveyQuestions.surveyId, id));
      await tx.delete(surveyTargets).where(eq(surveyTargets.surveyId, id));

      for (const [qi, q] of d.questions.entries()) {
        const [insertedQ] = await tx
          .insert(surveyQuestions)
          .values({
            surveyId:       id,
            organizationId: orgId,
            text:           q.text,
            type:           q.type,
            isRequired:     q.isRequired,
            sortOrder:      qi,
            likertPoints:   q.type === "likert" ? (q.likertPoints ?? null) : null,
            likertMinLabel: q.type === "likert" ? (q.likertMinLabel || null) : null,
            likertMaxLabel: q.type === "likert" ? (q.likertMaxLabel || null) : null,
          })
          .returning({ id: surveyQuestions.id });

        if ((q.type === "single" || q.type === "multiple") && q.options.length > 0) {
          await tx.insert(surveyQuestionOptions).values(
            q.options.map((o, oi) => ({
              questionId:     insertedQ.id,
              organizationId: orgId,
              text:           o.text,
              sortOrder:      oi,
            })),
          );
        }
      }

      if (resolvedTargets.length > 0) {
        await tx.insert(surveyTargets).values(
          resolvedTargets.map((t) => ({
            surveyId:       id,
            organizationId: orgId,
            targetType:     t.targetType,
            targetId:       t.targetId,
          })),
        );
      }
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "survey.updated",
      targetType:     "survey",
      targetId:       id,
      targetLabel:    d.title,
      summary:        `"${d.title}" ноорог судалгаа засварлагдлаа.`,
    });

    revalidatePath("/surveys/manage");
    revalidatePath(`/surveys/manage/${id}`);
    return { ok: true, data: { id } };
  } catch {
    return { ok: false, error: "Судалгаа засварлахад алдаа гарлаа." };
  }
}

// ── publishSurvey / closeSurvey / deleteSurveyDraft ────────────

export async function publishSurvey(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("survey:manage");
    const orgId   = await getSessionOrgId();

    const [survey] = await db
      .select({
        id: surveys.id, title: surveys.title, status: surveys.status, closesAt: surveys.closesAt,
        audienceType: surveys.audienceType, isMandatory: surveys.isMandatory,
      })
      .from(surveys)
      .where(and(eq(surveys.id, id), eq(surveys.organizationId, orgId)))
      .limit(1);
    if (!survey) return { ok: false, error: "Судалгаа олдсонгүй." };
    {
      const statusError = publishSurveyStatusError(survey.status);
      if (statusError) return { ok: false, error: statusError };
    }

    // Хаах хугацаа хэтэрсэн бол нийтлэх утгагүй (шууд хаалттай, хэн ч хариулахгүй).
    // opens_at ирээдүйд байж болно (урьдчилан нийтлэх). closes_at NULL бол хугацаагүй — шалгахгүй.
    if (survey.closesAt && survey.closesAt.getTime() < Date.now()) {
      return { ok: false, error: "Хаах хугацаа хэтэрсэн судалгааг нийтлэх боломжгүй." };
    }

    const [{ cnt }] = await db
      .select({ cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
      .from(surveyQuestions)
      .where(and(eq(surveyQuestions.surveyId, id), eq(surveyQuestions.organizationId, orgId)));
    if ((cnt ?? 0) === 0) return { ok: false, error: "Асуултгүй судалгаа нийтлэх боломжгүй." };

    // SURV-004: atomic check-and-set
    const [published] = await db
      .update(surveys)
      .set({ status: "published", updatedAt: new Date() })
      .where(and(eq(surveys.id, id), eq(surveys.organizationId, orgId), eq(surveys.status, survey.status)))
      .returning({ id: surveys.id });
    if (!published) return { ok: false, error: STALE_STATE_MESSAGE };

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "survey.published",
      targetType:     "survey",
      targetId:       id,
      targetLabel:    survey.title,
      summary:        `"${survey.title}" судалгаа нийтлэгдлээ.`,
    });

    // Оногдсон бүх ажилтанд мэдэгдэл (заавалд онцгой текст). Compliance шиг ХААХГҮЙ —
    // зөвхөн сануулга. Fire-and-forget.
    void (async () => {
      const targetRows = await db
        .select({ targetType: surveyTargets.targetType, targetId: surveyTargets.targetId })
        .from(surveyTargets)
        .where(and(eq(surveyTargets.surveyId, id), eq(surveyTargets.organizationId, orgId)));
      const userIds = await resolveSurveyTargetUserIds(
        orgId, survey.audienceType as SurveyAudienceType, targetRows,
      );
      const title = survey.isMandatory ? "Заавал судалгаа" : "Шинэ судалгаа";
      const body  = survey.isMandatory
        ? `"${survey.title}" заавал бөглөх судалгаа нийтлэгдлээ.`
        : `"${survey.title}" судалгаанд оролцоно уу.`;
      await Promise.all(userIds.map((uid) =>
        notify({
          organizationId: orgId,
          userId:         uid,
          actorId:        session.user.id,
          type:           "survey.published",
          title,
          body,
          link:           "/surveys",
        }),
      ));
    })();

    revalidatePath("/surveys/manage");
    revalidatePath("/surveys");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Судалгаа нийтлэхэд алдаа гарлаа." };
  }
}

export async function closeSurvey(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("survey:manage");
    const orgId   = await getSessionOrgId();

    const [survey] = await db
      .select({ id: surveys.id, title: surveys.title, status: surveys.status })
      .from(surveys)
      .where(and(eq(surveys.id, id), eq(surveys.organizationId, orgId)))
      .limit(1);
    if (!survey) return { ok: false, error: "Судалгаа олдсонгүй." };
    {
      const statusError = closeSurveyStatusError(survey.status);
      if (statusError) return { ok: false, error: statusError };
    }

    const [closed] = await db
      .update(surveys)
      .set({ status: "closed", updatedAt: new Date() })
      .where(and(eq(surveys.id, id), eq(surveys.organizationId, orgId), eq(surveys.status, survey.status)))
      .returning({ id: surveys.id });
    if (!closed) return { ok: false, error: STALE_STATE_MESSAGE };

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "survey.closed",
      targetType:     "survey",
      targetId:       id,
      targetLabel:    survey.title,
      summary:        `"${survey.title}" судалгаа хаагдлаа.`,
    });

    revalidatePath("/surveys/manage");
    revalidatePath("/surveys");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Судалгаа хаахад алдаа гарлаа." };
  }
}

export async function deleteSurveyDraft(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("survey:manage");
    const orgId   = await getSessionOrgId();

    const [survey] = await db
      .select({ id: surveys.id, title: surveys.title, status: surveys.status })
      .from(surveys)
      .where(and(eq(surveys.id, id), eq(surveys.organizationId, orgId)))
      .limit(1);
    if (!survey) return { ok: false, error: "Судалгаа олдсонгүй." };
    if (survey.status !== "draft") return { ok: false, error: "Зөвхөн ноорог судалгааг устгах боломжтой." };

    await db.delete(surveys).where(and(eq(surveys.id, id), eq(surveys.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "survey.deleted",
      targetType:     "survey",
      targetId:       id,
      targetLabel:    survey.title,
      summary:        `"${survey.title}" ноорог судалгаа устгагдлаа.`,
    });

    revalidatePath("/surveys/manage");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Судалгаа устгахад алдаа гарлаа." };
  }
}

// ── getSurveys (manage list) ───────────────────────────────────

export async function getSurveys(): Promise<ActionResult<SurveyListItem[]>> {
  try {
    await requirePermission("survey:manage");
    const orgId = await getSessionOrgId();
    await closeExpiredSurveys(orgId); // SURV-003 lazy auto-close

    const rows = await db
      .select()
      .from(surveys)
      .where(eq(surveys.organizationId, orgId))
      .orderBy(desc(surveys.createdAt));

    if (rows.length === 0) return { ok: true, data: [] };

    const ids = rows.map((r) => r.id);
    const [qCounts, tCounts] = await Promise.all([
      db
        .select({ surveyId: surveyQuestions.surveyId, cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
        .from(surveyQuestions)
        .where(inArray(surveyQuestions.surveyId, ids))
        .groupBy(surveyQuestions.surveyId),
      db
        .select({ surveyId: surveyTargets.surveyId, cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
        .from(surveyTargets)
        .where(inArray(surveyTargets.surveyId, ids))
        .groupBy(surveyTargets.surveyId),
    ]);
    const qMap = new Map(qCounts.map((r) => [r.surveyId, r.cnt]));
    const tMap = new Map(tCounts.map((r) => [r.surveyId, r.cnt]));

    return {
      ok: true,
      data: rows.map((r) => ({
        id:            r.id,
        title:         r.title,
        description:   r.description,
        audienceType:  r.audienceType as SurveyAudienceType,
        isAnonymous:   r.isAnonymous,
        isMandatory:   r.isMandatory,
        opensAt:       r.opensAt,
        closesAt:      r.closesAt,
        status:        r.status,
        createdAt:     r.createdAt,
        questionCount: qMap.get(r.id) ?? 0,
        targetCount:   tMap.get(r.id) ?? 0,
      })),
    };
  } catch {
    return { ok: false, error: "Судалгаанууд татахад алдаа гарлаа." };
  }
}

// ── getSurveyDetail ────────────────────────────────────────────

export async function getSurveyDetail(id: string): Promise<ActionResult<SurveyDetail>> {
  try {
    await requirePermission("survey:manage");
    const orgId = await getSessionOrgId();
    await closeExpiredSurveys(orgId); // SURV-003 lazy auto-close

    const detail = await loadSurveyDetail(id, orgId);
    if (!detail) return { ok: false, error: "Судалгаа олдсонгүй." };
    return { ok: true, data: detail };
  } catch {
    return { ok: false, error: "Судалгаа татахад алдаа гарлаа." };
  }
}

// ── getSurveyTargetOptions ─────────────────────────────────────

export async function getSurveyTargetOptions(): Promise<ActionResult<{
  units:     SurveyTargetOption[];
  positions: SurveyTargetOption[];
  users:     SurveyTargetOption[];
}>> {
  try {
    await requirePermission("survey:manage");
    const orgId = await getSessionOrgId();

    const { orgUnits, positions } = await import("@/db/schema/organizations");

    const [unitRows, posRows, userRows] = await Promise.all([
      db
        .select({ id: orgUnits.id, label: orgUnits.name })
        .from(orgUnits)
        .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
        .orderBy(asc(orgUnits.name)),
      db
        .select({ id: positions.id, label: positions.name })
        .from(positions)
        .where(eq(positions.organizationId, orgId))
        .orderBy(asc(positions.name)),
      db
        .select({
          id:    users.id,
          label: sql<string>`concat(${users.lastName}, ' ', ${users.firstName})`.as("label"),
        })
        .from(users)
        .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
        .orderBy(asc(users.lastName), asc(users.firstName)),
    ]);

    return { ok: true, data: { units: unitRows, positions: posRows, users: userRows } };
  } catch {
    return { ok: false, error: "Өгөгдөл татахад алдаа гарлаа." };
  }
}
