import { PageHeader } from "@/components/shared/PageHeader";
import { getMyQuizzes } from "@/server/actions/quiz-take";
import { MyQuizList } from "./_components/MyQuizList";

export const metadata = { title: "Миний тест" };

export default async function MyQuizPage() {
  const result = await getMyQuizzes();
  const quizzes = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <PageHeader title="Миний тест" description="Танд оногдсон тест, шалгалтууд" />
      <MyQuizList quizzes={quizzes} />
    </div>
  );
}
