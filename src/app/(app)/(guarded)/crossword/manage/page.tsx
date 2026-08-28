import Link from "next/link";
import { Plus } from "lucide-react";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission } from "@/lib/rbac";
import { getCrosswords } from "@/server/actions/crossword";
import { CrosswordManageClient } from "./_components/CrosswordManageClient";

export const metadata = { title: "Үгийн сүлжээ үүсгэх" };

export default async function CrosswordManagePage() {
  try {
    await requirePermission("crossword:manage");
  } catch {
    redirect("/forbidden");
  }

  const result = await getCrosswords();
  const crosswords = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Үгийн сүлжээ үүсгэх"
        description="Асуултын сангаас сонгож үгийн сүлжээ автоматаар үүсгэх"
        actions={
          <Link
            href="/crossword/manage/new"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Шинэ үгийн сүлжээ
          </Link>
        }
      />
      <CrosswordManageClient crosswords={crosswords} />
    </div>
  );
}
