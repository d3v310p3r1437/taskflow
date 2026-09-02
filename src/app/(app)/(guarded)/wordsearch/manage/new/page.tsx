import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission } from "@/lib/rbac";
import { getWordSearchCategories } from "@/server/actions/wordsearch-words";
import { PuzzleForm } from "./_components/PuzzleForm";

export const metadata = { title: "Шинэ үг олдог үүсгэх" };

export default async function NewWordSearchPuzzlePage() {
  try {
    await requirePermission("wordsearch:manage");
  } catch {
    redirect("/forbidden");
  }

  const categoriesRes = await getWordSearchCategories();
  const categories = categoriesRes.ok ? categoriesRes.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Шинэ үг олдог үүсгэх"
        description="Хэл, ангилал, хэмжээ өгнө үү — үгийг сангаас автоматаар сонгоно."
        breadcrumbs={[
          { label: "Үг олдог удирдах", href: "/wordsearch/manage" },
          { label: "Шинэ үг олдог" },
        ]}
      />
      <PuzzleForm categories={categories} />
    </div>
  );
}
