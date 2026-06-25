import { PageHeader } from "@/components/shared";
import { MyScheduleClient } from "./_components/MyScheduleClient";

export default function MySchedulePage() {
  const now = new Date();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Миний хуваарь"
        description="Таны сарын ажлын цагийн хуваарь болон шөнийн цагийн нэгтгэл."
      />
      <MyScheduleClient
        initialYear={now.getFullYear()}
        initialMonth={now.getMonth() + 1}
      />
    </div>
  );
}
