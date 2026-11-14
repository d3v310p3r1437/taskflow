import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { guard } from "@/lib/rbac";
import { getWordSearchReport } from "@/server/actions/wordsearch-report";
import { WordSearchReportClient } from "./_components/WordSearchReportClient";

export const metadata = { title: "Үг олдогийн тайлан" };

export default async function WordSearchReportPage() {
  // WS-002: the action rethrows AuthError — guard() turns FORBIDDEN into /forbidden instead of a 500.
  const result = await guard(getWordSearchReport());
  if (!result.ok) redirect("/forbidden");

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/wordsearch/manage"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Үг олдог удирдах руу буцах
        </Link>
      </div>

      <PageHeader title="Үг олдогийн тайлан" description="Байгууллагын үг олдогийн нэгдсэн статистик" />

      <WordSearchReportClient initial={result.data} />
    </div>
  );
}
