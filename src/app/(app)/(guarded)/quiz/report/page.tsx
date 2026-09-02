import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { getQuizReport, getQuizTabAvailability } from "@/server/actions/quiz-report";
import { QuizReportClient } from "./_components/QuizReportClient";

export const metadata = { title: "Тестийн тайлан" };

const SCOPE_TITLE: Record<"org" | "unit" | "self", { title: string; description: string }> = {
  org:  { title: "Тестийн тайлан",           description: "Байгууллагын тест, шалгалтын нэгдсэн статистик" },
  unit: { title: "Нэгжийн тестийн тайлан",    description: "Нэгжийн хүрээний тест, шалгалтын статистик" },
  self: { title: "Миний тестийн статистик",   description: "Таны өгсөн тест, оролцсон уралдааны дүн" },
};

export default async function QuizReportPage() {
  const [result, availabilityResult] = await Promise.all([
    getQuizReport(),
    getQuizTabAvailability(),
  ]);
  if (!result.ok) redirect("/forbidden");

  const availability = availabilityResult.ok
    ? availabilityResult.data
    : { live: false, crossword: false, wordsearch: false, standard: false, compliance: false, practice: false };

  const { title, description } = SCOPE_TITLE[result.data.scope];

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/quiz"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Тест рүү буцах
        </Link>
      </div>

      <PageHeader title={title} description={description} />

      <QuizReportClient initial={result.data} availability={availability} />
    </div>
  );
}
