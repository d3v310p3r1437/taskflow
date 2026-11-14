import { PageHeader } from "@/components/shared";
import { guard } from "@/lib/rbac";
import { listPositionShiftAssignments, listActiveShiftTypes } from "@/server/actions/work-schedule";
import { PositionShiftClient } from "../_components/PositionShiftClient";

export default async function WorkSchedulePositionsPage() {
  // SEC-002 / SCHED-009: guard the whole Promise.all — a sibling's AuthError used to win the race (500).
  const [assignments, shiftTypesResult] = await guard(Promise.all([
    listPositionShiftAssignments(),
    listActiveShiftTypes(),
  ]));
  const shiftTypes = shiftTypesResult.ok ? shiftTypesResult.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Албан тушаалын цагийн тохиргоо"
        description="Албан тушаал бүрт default цагийн хуваарь тохируулна"
        breadcrumbs={[
          { label: "Нүүр", href: "/dashboard" },
          { label: "Цагийн хуваарь", href: "/work-schedule" },
          { label: "Албан тушаалын тохиргоо" },
        ]}
      />
      <PositionShiftClient assignments={assignments} shiftTypes={shiftTypes} />
    </div>
  );
}
