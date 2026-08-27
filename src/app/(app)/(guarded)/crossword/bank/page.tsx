import { PageHeader } from "@/components/shared";
import { getMyPermissions } from "@/lib/rbac";
import { redirect } from "next/navigation";
import { getCrosswordQuestions, getCrosswordCategories } from "@/server/actions/crossword-questions";
import { CrosswordBankClient } from "./_components/CrosswordBankClient";

export default async function CrosswordBankPage() {
  const perms = await getMyPermissions();
  if (!perms.includes("*") && !perms.includes("crossword:manage")) {
    redirect("/forbidden");
  }

  const [qResult, catResult] = await Promise.all([
    getCrosswordQuestions({ page: 1, pageSize: 20 }),
    getCrosswordCategories(),
  ]);
  const questions  = qResult.ok   ? qResult.data.questions : [];
  const total      = qResult.ok   ? qResult.data.total     : 0;
  const categories = catResult.ok ? catResult.data         : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Үгийн сүлжээ — асуултын сан"
        description="Асуулт, хариултын санг удирдах"
      />
      <CrosswordBankClient
        initialQuestions={questions}
        initialTotal={total}
        categories={categories}
      />
    </div>
  );
}
