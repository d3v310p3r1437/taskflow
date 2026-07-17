import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission } from "@/lib/rbac";
import { getSurveys } from "@/server/actions/survey";
import { SurveyManageClient } from "./_components/SurveyManageClient";

export const metadata = { title: "Судалгаа удирдах" };

export default async function SurveyManagePage() {
  try {
    await requirePermission("survey:manage");
  } catch {
    redirect("/forbidden");
  }

  const result = await getSurveys();
  const surveys = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Судалгаа удирдах"
        description="Судалгаа үүсгэх, нийтлэх, хаах"
        actions={
          <Link
            href="/surveys/manage/new"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Шинэ судалгаа
          </Link>
        }
      />
      <SurveyManageClient surveys={surveys} />
    </div>
  );
}
