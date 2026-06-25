import { PageHeader } from "@/components/shared";
import { guard } from "@/lib/rbac";
import { listShiftTypes, listActiveShiftTypes } from "@/server/actions/work-schedule";
import { ShiftTypesClient } from "./_components/ShiftTypesClient";

export default async function WorkSchedulePage() {
  const shiftTypes = await guard(listShiftTypes());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Цагийн хуваарь"
        description="Байгууллагын ажлын цагийн төрлийг тодорхойлох"
        breadcrumbs={[
          { label: "Нүүр", href: "/dashboard" },
          { label: "Цагийн хуваарь" },
        ]}
      />
      <ShiftTypesClient data={shiftTypes} />
    </div>
  );
}
