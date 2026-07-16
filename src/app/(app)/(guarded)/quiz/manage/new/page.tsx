import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission } from "@/lib/rbac";
import { getCategories } from "@/server/actions/quiz-questions";
import { getTargetOptions, getQuestionsForLivePicker } from "@/server/actions/quiz";
import { QuizForm } from "./_components/QuizForm";

export const metadata = { title: "Шинэ тест үүсгэх" };

export default async function NewQuizPage() {
  try {
    await requirePermission("quiz:manage");
  } catch {
    redirect("/forbidden");
  }

  const [catRes, optRes, qsRes] = await Promise.all([
    getCategories(),
    getTargetOptions(),
    getQuestionsForLivePicker(),
  ]);

  const categories = catRes.ok ? catRes.data : [];
  const opts       = optRes.ok ? optRes.data : { units: [], positions: [], users: [] };
  const questions  = qsRes.ok  ? qsRes.data  : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Шинэ тест үүсгэх"
        description="Тохиргоо хийж, найрлага зохиогоод ноорог хадгална уу."
      />
      <QuizForm
        categories={categories}
        units={opts.units}
        positions={opts.positions}
        users={opts.users}
        questions={questions}
      />
    </div>
  );
}
