import { PageHeader } from "@/components/shared";
import { getMyPermissions } from "@/lib/rbac";
import { redirect } from "next/navigation";
import { getWordSearchWords, getWordSearchCategories } from "@/server/actions/wordsearch-words";
import { WordSearchBankClient } from "./_components/WordSearchBankClient";

export default async function WordSearchBankPage() {
  const perms = await getMyPermissions();
  if (!perms.includes("*") && !perms.includes("wordsearch:manage")) {
    redirect("/forbidden");
  }

  const [wResult, catResult] = await Promise.all([
    getWordSearchWords({ page: 1, pageSize: 20 }),
    getWordSearchCategories(),
  ]);
  const words      = wResult.ok   ? wResult.data.words : [];
  const total      = wResult.ok   ? wResult.data.total : 0;
  const categories = catResult.ok ? catResult.data     : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Үг олдог — үгийн сан"
        description="Ангилал, хэлээр үгийн санг удирдах"
      />
      <WordSearchBankClient
        initialWords={words}
        initialTotal={total}
        categories={categories}
      />
    </div>
  );
}
