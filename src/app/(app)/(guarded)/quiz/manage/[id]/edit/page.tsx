import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission } from "@/lib/rbac";
import { getCategories } from "@/server/actions/quiz-questions";
import { getTargetOptions, getQuestionsForLivePicker, getQuizForEdit } from "@/server/actions/quiz";
import { QuizForm } from "../../new/_components/QuizForm";

export const metadata = { title: "Ноорог тест засах" };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditQuizPage({ params }: Props) {
  try {
    await requirePermission("quiz:manage");
  } catch {
    redirect("/forbidden");
  }

  const { id } = await params;

  const editRes = await getQuizForEdit(id);
  if (!editRes.ok) redirect(`/quiz/manage/${id}`);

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
        title="Ноорог тест засах"
        description="Зөвхөн ноорог төлөвтэй тестийг засах боломжтой."
      />
      {(editRes.data.audienceType === "units" || editRes.data.audienceType === "positions") && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
          Энэ тест нэгж/албан тушаалаар чиглүүлсэн тул анхны сонголтыг бүрэн сэргээх боломжгүй.
          Хадгалахын өмнө зорилтот хүрээгээ дахин сонгоно уу.
        </div>
      )}
      <QuizForm
        categories={categories}
        units={opts.units}
        positions={opts.positions}
        users={opts.users}
        questions={questions}
        initial={editRes.data}
      />
    </div>
  );
}
