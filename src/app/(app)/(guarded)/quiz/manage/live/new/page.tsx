import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { db } from "@/db";
import { eq, and } from "drizzle-orm";
import { quizzes } from "@/db/schema/quiz";
import { getQuestionsForLivePicker } from "@/server/actions/quiz";
import { LiveSessionForm } from "./_components/LiveSessionForm";

interface Props {
  searchParams: Promise<{ quizId?: string }>;
}

export default async function NewLiveSessionPage({ searchParams }: Props) {
  try {
    await requirePermission("quiz:manage");
  } catch {
    redirect("/forbidden");
  }

  const { quizId } = await searchParams;
  if (!quizId) redirect("/quiz/manage");

  const orgId = await getSessionOrgId();
  const [quiz] = await db
    .select({ id: quizzes.id, title: quizzes.title, mode: quizzes.mode, status: quizzes.status })
    .from(quizzes)
    .where(and(eq(quizzes.id, quizId), eq(quizzes.organizationId, orgId)))
    .limit(1);

  if (!quiz || quiz.mode !== "live" || quiz.status !== "published") {
    redirect("/quiz/manage");
  }

  const questionsResult = await getQuestionsForLivePicker();
  const questions = questionsResult.ok ? questionsResult.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Уралдааны сесс үүсгэх"
        description={`"${quiz.title}" тест дээр суурилсан уралдааны горим`}
      />
      <LiveSessionForm quizId={quiz.id} quizTitle={quiz.title} questions={questions} />
    </div>
  );
}
