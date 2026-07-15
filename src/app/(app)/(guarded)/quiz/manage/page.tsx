import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission } from "@/lib/rbac";
import { getQuizzes } from "@/server/actions/quiz";
import { QuizManageClient } from "./_components/QuizManageClient";
import { redirect } from "next/navigation";

export const metadata = { title: "Тест удирдах" };

export default async function QuizManagePage() {
  try {
    await requirePermission("quiz:manage");
  } catch {
    redirect("/forbidden");
  }

  const result = await getQuizzes();
  const quizzes = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Тест удирдах"
        description="Тест үүсгэх, нийтлэх, хаах"
        actions={
          <Link
            href="/quiz/manage/new"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Шинэ тест
          </Link>
        }
      />
      <QuizManageClient quizzes={quizzes} />
    </div>
  );
}
