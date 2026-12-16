import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { getQuizReport, getQuizTabAvailability, type QuizTabAvailability } from "@/server/actions/quiz-report";
import { getCrosswordTabAvailability } from "@/server/actions/crossword-report";
import { getWordSearchTabAvailability } from "@/server/actions/wordsearch-report";
import { getMyModules } from "@/lib/modules/state";
import { QuizReportClient } from "./_components/QuizReportClient";

export const metadata = { title: "Тестийн тайлан" };

const SCOPE_TITLE: Record<"org" | "unit" | "self", { title: string; description: string }> = {
  org:  { title: "Тестийн тайлан",           description: "Байгууллагын тест, шалгалтын нэгдсэн статистик" },
  unit: { title: "Нэгжийн тестийн тайлан",    description: "Нэгжийн хүрээний тест, шалгалтын статистик" },
  self: { title: "Миний тестийн статистик",   description: "Таны өгсөн тест, оролцсон уралдааны дүн" },
};

const NO_TABS: QuizTabAvailability = { live: false, crossword: false, wordsearch: false, standard: false, compliance: false, practice: false };

export default async function QuizReportPage() {
  // RM-23: shared route (quiz / crossword / wordsearch). With quiz off the quiz actions throw
  // FORBIDDEN, so only the crossword / word search tabs are read (each hides itself when its own
  // module is off — get…TabAvailability returns false).
  if (!(await getMyModules()).has("quiz")) {
    const [crossword, wordsearch] = await Promise.all([getCrosswordTabAvailability(), getWordSearchTabAvailability()]);
    return (
      <ReportShell title={SCOPE_TITLE.org.title} description={SCOPE_TITLE.org.description} showBack={false}>
        <QuizReportClient initial={null} availability={{ ...NO_TABS, crossword, wordsearch }} />
      </ReportShell>
    );
  }

  const [result, availabilityResult] = await Promise.all([
    getQuizReport(),
    getQuizTabAvailability(),
  ]);
  if (!result.ok) redirect("/forbidden");

  const availability = availabilityResult.ok ? availabilityResult.data : NO_TABS;

  const { title, description } = SCOPE_TITLE[result.data.scope];

  return (
    <ReportShell title={title} description={description}>
      <QuizReportClient initial={result.data} availability={availability} />
    </ReportShell>
  );
}

function ReportShell({ title, description, showBack = true, children }: {
  title: string; description: string; showBack?: boolean; children: React.ReactNode;
}) {
  return (
    <div className="space-y-6">
      {showBack && (
        <div>
          <Link
            href="/quiz"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Тест рүү буцах
          </Link>
        </div>
      )}

      <PageHeader title={title} description={description} />

      {children}
    </div>
  );
}
