import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { formatDate } from "@/lib/utils/format";
import { getSurveyReport } from "@/server/actions/survey-report";
import { SurveyReportClient } from "./_components/SurveyReportClient";

export const metadata = { title: "Судалгааны тайлан" };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function SurveyReportPage({ params }: Props) {
  const { id } = await params;
  const result = await getSurveyReport(id);
  if (!result.ok) redirect("/forbidden");

  const data = result.data;

  return (
    <div className="space-y-6">
      <Link
        href="/surveys?tab=manage"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Судалгаа удирдах руу буцах
      </Link>

      <PageHeader
        title={data.title}
        description={`Тайлан · Үүсгэсэн: ${formatDate(data.createdAt)}${data.closesAt ? ` · Хаах: ${formatDate(data.closesAt)}` : ""}`}
      />

      <SurveyReportClient data={data} />
    </div>
  );
}
