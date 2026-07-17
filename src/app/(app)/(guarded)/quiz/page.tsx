import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { getMyQuizzes } from "@/server/actions/quiz-take";
import { getMyLiveSessions } from "@/server/actions/quiz-live";
import { getMyPracticeQuizzes } from "@/server/actions/quiz-practice";
import { MyQuizList } from "./_components/MyQuizList";
import { MyLiveSessionList } from "./_components/MyLiveSessionList";
import { MyPracticeList } from "./_components/MyPracticeList";

export const metadata = { title: "Миний тест" };

export default async function MyQuizPage() {
  const [quizResult, liveResult, practiceResult] = await Promise.all([
    getMyQuizzes(),
    getMyLiveSessions(),
    getMyPracticeQuizzes(),
  ]);
  const quizzes         = quizResult.ok     ? quizResult.data     : [];
  const liveSessions    = liveResult.ok     ? liveResult.data     : [];
  const practiceQuizzes = practiceResult.ok ? practiceResult.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Миний тест"
        description="Танд оногдсон тест, шалгалтууд"
        actions={
          <Link
            href="/quiz/report"
            className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/40 transition-colors"
          >
            <BarChart3 className="h-4 w-4" />
            Тайлан
          </Link>
        }
      />
      {liveSessions.length > 0 && <MyLiveSessionList sessions={liveSessions} />}
      <MyPracticeList quizzes={practiceQuizzes} />
      <MyQuizList quizzes={quizzes} />
    </div>
  );
}
