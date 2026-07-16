import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/rbac";
import { getQuizDetail } from "@/server/actions/quiz";
import { getActiveLiveSessionsForQuiz, type LiveQuizListItem } from "@/server/actions/quiz-live";
import { QuizDetailClient } from "./_components/QuizDetailClient";

export const metadata = { title: "Тест дэлгэрэнгүй" };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function QuizDetailPage({ params }: Props) {
  try {
    await requirePermission("quiz:manage");
  } catch {
    redirect("/forbidden");
  }

  const { id } = await params;

  const detailRes = await getQuizDetail(id);
  if (!detailRes.ok) redirect("/quiz/manage");

  const quiz = detailRes.data;

  let sessions: LiveQuizListItem[] = [];
  if (quiz.mode === "live") {
    const sessRes = await getActiveLiveSessionsForQuiz(id);
    if (sessRes.ok) sessions = sessRes.data;
  }

  return <QuizDetailClient quiz={quiz} sessions={sessions} />;
}
