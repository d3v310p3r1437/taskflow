import { PageHeader } from "@/components/shared";
import { MyKpiClient } from "./_components/MyKpiClient";

export const metadata = { title: "KPI" };

export default function MyKpiPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Миний KPI"
        description="Гүйцэтгэлийн зорилтын биелэлт — мөчлөгөөр автомат тооцоо"
      />
      <MyKpiClient />
    </div>
  );
}
