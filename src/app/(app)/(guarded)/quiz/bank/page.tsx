import { PageHeader } from "@/components/shared";
import { getMyPermissions } from "@/lib/rbac";
import { redirect } from "next/navigation";
import { getCategories, getQuestions } from "@/server/actions/quiz-questions";
import { QuizBankClient } from "./_components/QuizBankClient";

export default async function QuizBankPage() {
  const perms = await getMyPermissions();
  if (!perms.includes("*") && !perms.includes("quiz:manage")) {
    redirect("/forbidden");
  }

  const [catResult, qResult] = await Promise.all([
    getCategories(),
    getQuestions({ page: 1, pageSize: 20 }),
  ]);

  const categories = catResult.ok ? catResult.data : [];
  const questions  = qResult.ok   ? qResult.data.questions : [];
  const total      = qResult.ok   ? qResult.data.total     : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Асуултын сан"
        description="Тестийн асуулт, хариулт, ангилалуудыг удирдах"
      />
      <QuizBankClient
        categories={categories}
        initialQuestions={questions}
        initialTotal={total}
      />
    </div>
  );
}
