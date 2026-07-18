import { PageHeader } from "@/components/shared";
import { KpiReportClient } from "./_components/KpiReportClient";

export const metadata = { title: "KPI тайлан" };

export default function KpiReportPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="KPI тайлан"
        description="Ажилтнаар нийт биелэлт, зэрэглэлийн тархалт"
      />
      <KpiReportClient />
    </div>
  );
}
