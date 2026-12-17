import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { getMyQuizzes, getMyComplianceQuizzes } from "@/server/actions/quiz-take";
import { getMyLiveSessions } from "@/server/actions/quiz-live";
import { getMyPracticeQuizzes } from "@/server/actions/quiz-practice";
import { getMyCrosswords } from "@/server/actions/crossword-play";
import { getMyWordSearches } from "@/server/actions/wordsearch-play";
import { getMyModules } from "@/lib/modules/state";
import { MyQuizBoard } from "../_components/MyQuizBoard";

export const metadata = { title: "Миний тест" };

export default async function MyQuizPage() {
  // RM-23: үгийн сүлжээ / үг олдог модуль унтраалттай бол тэдгээрийн картыг уншихгүй (хоосон).
  const modules = await getMyModules();
  const none = Promise.resolve({ ok: true as const, data: [] });
  const [quizResult, liveResult, practiceResult, complianceResult, crosswordResult, wordsearchResult] = await Promise.all([
    getMyQuizzes(),
    getMyLiveSessions(),
    getMyPracticeQuizzes(),
    getMyComplianceQuizzes(),
    modules.has("crossword") ? getMyCrosswords() : none,
    modules.has("wordsearch") ? getMyWordSearches() : none,
  ]);
  const quizzes           = quizResult.ok       ? quizResult.data       : [];
  const liveSessions      = liveResult.ok       ? liveResult.data       : [];
  const practiceQuizzes   = practiceResult.ok   ? practiceResult.data   : [];
  const complianceQuizzes = complianceResult.ok ? complianceResult.data : [];
  const crosswords        = crosswordResult.ok  ? crosswordResult.data  : [];
  const wordsearches      = wordsearchResult.ok ? wordsearchResult.data : [];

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
      <MyQuizBoard
        quizzes={quizzes}
        liveSessions={liveSessions}
        practiceQuizzes={practiceQuizzes}
        complianceQuizzes={complianceQuizzes}
        crosswords={crosswords}
        wordsearches={wordsearches}
      />
    </div>
  );
}
