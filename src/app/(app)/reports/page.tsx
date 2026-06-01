import { FileBarChart2 } from "lucide-react";
import { guard, requirePermission } from "@/lib/rbac";
import { getReportablePlans, getPlanFulfillmentReport } from "@/server/actions/reports";
import { ReportPlanSelector } from "./_components/ReportPlanSelector";
import { ReportPreviewTable } from "./_components/ReportPreviewTable";
import { ExportButtons } from "./_components/ExportButtons";

interface Props {
  searchParams: Promise<{ planId?: string }>;
}

export default async function ReportsPage({ searchParams }: Props) {
  await guard(requirePermission("reports:view"));

  const { planId } = await searchParams;
  const [plans, report] = await Promise.all([
    getReportablePlans(),
    planId ? getPlanFulfillmentReport(planId) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <h1 className="text-2xl font-semibold text-foreground">Тайлан</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Төлөвлөгөөний биелэлтийн тайлан үзэх, экспорт хийх
        </p>
      </div>

      {/* Filter + export bar */}
      <div className="rounded-xl border border-border bg-card p-4 print:hidden">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[240px] max-w-sm">
            <ReportPlanSelector plans={plans} selectedId={planId} />
          </div>
          {report && planId && <ExportButtons planId={planId} />}
        </div>
      </div>

      {/* Preview */}
      {report ? (
        <ReportPreviewTable report={report} />
      ) : planId ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Тайлан олдсонгүй эсвэл та энэ төлөвлөгөөнд хандах эрхгүй байна.
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card p-10 flex flex-col items-center gap-3 text-center text-muted-foreground print:hidden">
          <FileBarChart2 className="h-10 w-10 opacity-40" />
          <p className="text-sm">
            Тайлан харахын тулд дээрх жагсаалтаас төлөвлөгөө сонгоно уу.
          </p>
        </div>
      )}
    </div>
  );
}
