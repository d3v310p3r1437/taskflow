import { PageHeader, EmptyState } from "@/components/shared";
import { CalendarRange } from "lucide-react";
import { getOkrCycles } from "@/server/actions/okr";
import { OkrReportClient } from "./_components/OkrReportClient";

export const metadata = { title: "OKR тайлан" };

type PageProps = { searchParams: Promise<{ cycle?: string }> };

export default async function OkrReportPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const cyclesRes = await getOkrCycles();
  const cycles = cyclesRes.ok ? cyclesRes.data : [];

  if (cycles.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="OKR тайлан" description="Зорилгын биелэлт, ахицын нэгдсэн дүн" />
        <EmptyState icon={CalendarRange} title="Мөчлөг алга" description="OKR мөчлөг үүсгэсний дараа тайлан харагдана." />
      </div>
    );
  }

  const selectedId = cycles.find((c) => c.id === sp.cycle)?.id
    ?? cycles.find((c) => c.status === "active")?.id
    ?? cycles[0].id;

  return (
    <div className="space-y-6">
      <PageHeader title="OKR тайлан" description="Зорилгын биелэлт, ахицын нэгдсэн дүн (хамрах хүрээгээр)" />
      <OkrReportClient
        cycles={cycles.map((c) => ({ id: c.id, title: c.title }))}
        initialCycleId={selectedId}
      />
    </div>
  );
}
