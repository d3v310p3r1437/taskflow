import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { getRequestReport } from "@/server/actions/service-requests";
import { RequestReportClient } from "./_components/RequestReportClient";

const SCOPE_TITLE: Record<"org" | "unit" | "self", { title: string; description: string }> = {
  org:  { title: "Үйлчилгээний хүсэлтийн тайлан",    description: "Байгууллагын нэгдсэн статистик ба ажилтнаар гүйцэтгэл" },
  unit: { title: "Нэгжийн хүсэлтийн тайлан",          description: "Нэгжийн хүрээний статистик ба ажилтнаар гүйцэтгэл" },
  self: { title: "Миний гүйцэтгэлийн статистик",       description: "Таньд ирсэн хүсэлтийн нэгдсэн байдал" },
};

export default async function RequestReportPage() {
  const result = await getRequestReport();
  if (!result.ok) redirect("/forbidden");

  const { title, description } = SCOPE_TITLE[result.data.scope];

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/requests"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Хүсэлтүүд рүү буцах
        </Link>
      </div>

      <PageHeader title={title} description={description} />

      <RequestReportClient initial={result.data} />
    </div>
  );
}
