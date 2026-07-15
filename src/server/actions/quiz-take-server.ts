// RSC-callable server helpers (no "use server" — imported directly by page RSCs)
import { eq, and, asc, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  quizzes, quizAttempts, quizAttemptQuestions, quizQuestions, quizAnswers,
} from "@/db/schema/quiz";
import type { AttemptQuestion } from "./quiz-take";

export type AttemptForTake = {
  quizTitle:       string;
  durationMinutes: number;
  questions:       AttemptQuestion[];
};

export async function loadAttemptForTake(
  attemptId: string,
  orgId: string,
): Promise<AttemptForTake | null> {
  // Get attempt → quiz info
  const [attemptRow] = await db
    .select({
      quizId:          quizAttempts.quizId,
      title:           quizzes.title,
      durationMinutes: quizzes.durationMinutes,
    })
    .from(quizAttempts)
    .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
    .where(and(
      eq(quizAttempts.id, attemptId),
      eq(quizAttempts.organizationId, orgId),
    ))
    .limit(1);

  if (!attemptRow) return null;

  const rows = await db
    .select({
      attemptQuestionId: quizAttemptQuestions.id,
      questionId:        quizAttemptQuestions.questionId,
      selectedAnswerId:  quizAttemptQuestions.selectedAnswerId,
      sortOrder:         quizAttemptQuestions.sortOrder,
      questionText:      quizQuestions.text,
      questionImageUrl:  quizQuestions.imageUrl,
    })
    .from(quizAttemptQuestions)
    .innerJoin(quizQuestions, eq(quizAttemptQuestions.questionId, quizQuestions.id))
    .where(eq(quizAttemptQuestions.attemptId, attemptId))
    .orderBy(asc(quizAttemptQuestions.sortOrder));

  if (rows.length === 0) return null;

  const qIds = rows.map((r) => r.questionId);
  const answers = await db
    .select({
      id:         quizAnswers.id,
      questionId: quizAnswers.questionId,
      text:       quizAnswers.text,
      imageUrl:   quizAnswers.imageUrl,
      sortOrder:  quizAnswers.sortOrder,
    })
    .from(quizAnswers)
    .where(and(
      inArray(quizAnswers.questionId, qIds),
      eq(quizAnswers.organizationId, orgId),
    ))
    .orderBy(asc(quizAnswers.sortOrder));

  const answersByQ = new Map<string, typeof answers>();
  for (const a of answers) {
    if (!answersByQ.has(a.questionId)) answersByQ.set(a.questionId, []);
    answersByQ.get(a.questionId)!.push(a);
  }

  const questions: AttemptQuestion[] = rows.map((r) => ({
    attemptQuestionId: r.attemptQuestionId,
    questionId:        r.questionId,
    questionText:      r.questionText,
    questionImageUrl:  r.questionImageUrl,
    explanation:       null,
    sortOrder:         r.sortOrder,
    selectedAnswerId:  r.selectedAnswerId,
    answers: (answersByQ.get(r.questionId) ?? []).map((a) => ({
      id:        a.id,
      text:      a.text,
      imageUrl:  a.imageUrl,
      sortOrder: a.sortOrder,
    })),
  }));

  return {
    quizTitle:       attemptRow.title,
    durationMinutes: attemptRow.durationMinutes,
    questions,
  };
}
