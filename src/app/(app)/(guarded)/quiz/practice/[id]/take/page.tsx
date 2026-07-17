import { redirect } from "next/navigation";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { db } from "@/db";
import { quizAttempts, quizzes } from "@/db/schema/quiz";
import { and, eq } from "drizzle-orm";
import { PracticeTakeClient } from "./_components/PracticeTakeClient";
import { loadAttemptForTake } from "@/server/actions/quiz-take-server";

interface Props {
  params:       Promise<{ id: string }>;
  searchParams: Promise<{ a?: string }>;
}

export default async function PracticeTakePage({ params, searchParams }: Props) {
  const { id: quizId }   = await params;
  const { a: attemptId } = await searchParams;

  if (!attemptId) redirect("/quiz");

  const session = await requireSession();
  const orgId   = await getSessionOrgId();
  const userId  = session.user.id;

  // Оролдлого хэрэглэгчийнх бөгөөд практис тестийнх мөн эсэхийг батлана
  const [attempt] = await db
    .select({
      id:     quizAttempts.id,
      userId: quizAttempts.userId,
      status: quizAttempts.status,
      mode:   quizzes.mode,
    })
    .from(quizAttempts)
    .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
    .where(and(
      eq(quizAttempts.id, attemptId),
      eq(quizAttempts.organizationId, orgId),
    ))
    .limit(1);

  if (!attempt || attempt.userId !== userId) redirect("/quiz");
  if (attempt.mode !== "practice")           redirect("/quiz");
  if (attempt.status !== "in_progress")      redirect("/quiz");

  const data = await loadAttemptForTake(attemptId, orgId);
  if (!data) redirect("/quiz");

  return (
    <PracticeTakeClient
      attemptId={attemptId}
      quizId={quizId}
      quizTitle={data.quizTitle}
      questions={data.questions}
    />
  );
}
