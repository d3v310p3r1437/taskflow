import { redirect } from "next/navigation";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { db } from "@/db";
import { quizAttempts, quizzes } from "@/db/schema/quiz";
import { and, eq } from "drizzle-orm";
import { QuizTakeClient } from "./_components/QuizTakeClient";
import { loadAttemptForTake } from "@/server/actions/quiz-take-server";

interface Props {
  params:      Promise<{ id: string }>;
  searchParams: Promise<{ a?: string }>;
}

export default async function QuizTakePage({ params, searchParams }: Props) {
  const { id: quizId }     = await params;
  const { a: attemptId }   = await searchParams;

  if (!attemptId) redirect(`/quiz`);

  const session = await requireSession();
  const orgId   = await getSessionOrgId();
  const userId  = session.user.id;

  // Verify attempt belongs to user and is in_progress
  const [attempt] = await db
    .select({
      id:          quizAttempts.id,
      userId:      quizAttempts.userId,
      status:      quizAttempts.status,
      startedAt:   quizAttempts.startedAt,
      quizId:      quizAttempts.quizId,
    })
    .from(quizAttempts)
    .where(and(
      eq(quizAttempts.id, attemptId),
      eq(quizAttempts.organizationId, orgId),
    ))
    .limit(1);

  if (!attempt || attempt.userId !== userId) redirect("/quiz");

  // Already submitted → go to result
  if (attempt.status !== "in_progress") {
    redirect(`/quiz/attempts/${attemptId}`);
  }

  const data = await loadAttemptForTake(attemptId, orgId);
  if (!data) redirect("/quiz");

  return (
    <QuizTakeClient
      attemptId={attemptId}
      quizId={quizId}
      quizTitle={data.quizTitle}
      startedAt={attempt.startedAt.toISOString()}
      durationMinutes={data.durationMinutes}
      questions={data.questions}
    />
  );
}
