import Link from "next/link";
import { Plus } from "lucide-react";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission } from "@/lib/rbac";
import { getPuzzles } from "@/server/actions/wordsearch";
import { WordSearchManageClient } from "./_components/WordSearchManageClient";

export const metadata = { title: "Үг олдог үүсгэх" };

export default async function WordSearchManagePage() {
  try {
    await requirePermission("wordsearch:manage");
  } catch {
    redirect("/forbidden");
  }

  const result = await getPuzzles();
  const puzzles = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Үг олдог үүсгэх"
        description="Үгийн сангаас сонгож 8 чиглэлтэй үг олдогийн тор автоматаар үүсгэх"
        actions={
          <Link
            href="/wordsearch/manage/new"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Шинэ үг олдог
          </Link>
        }
      />
      <WordSearchManageClient puzzles={puzzles} />
    </div>
  );
}
