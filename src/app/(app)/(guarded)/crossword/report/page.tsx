import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { getCrosswordReport } from "@/server/actions/crossword-report";
import { CrosswordReportClient } from "./_components/CrosswordReportClient";

export const metadata = { title: "Үгийн сүлжээний тайлан" };

export default async function CrosswordReportPage() {
  const result = await getCrosswordReport();
  if (!result.ok) redirect("/forbidden");

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/crossword/manage"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Үгийн сүлжээ удирдах руу буцах
        </Link>
      </div>

      <PageHeader title="Үгийн сүлжээний тайлан" description="Байгууллагын үгийн сүлжээний нэгдсэн статистик" />

      <CrosswordReportClient initial={result.data} />
    </div>
  );
}
