import { PageHeader } from "@/components/shared/PageHeader";
import { getMyQuizzes } from "@/server/actions/quiz-take";
import { getMyLiveSessions } from "@/server/actions/quiz-live";
import { MyQuizList } from "./_components/MyQuizList";
import { MyLiveSessionList } from "./_components/MyLiveSessionList";

export const metadata = { title: "Миний тест" };

export default async function MyQuizPage() {
  const [quizResult, liveResult] = await Promise.all([
    getMyQuizzes(),
    getMyLiveSessions(),
  ]);
  const quizzes      = quizResult.ok  ? quizResult.data  : [];
  const liveSessions = liveResult.ok  ? liveResult.data  : [];

  return (
    <div className="space-y-6">
      <PageHeader title="Миний тест" description="Танд оногдсон тест, шалгалтууд" />
      {liveSessions.length > 0 && <MyLiveSessionList sessions={liveSessions} />}
      <MyQuizList quizzes={quizzes} />
    </div>
  );
}
