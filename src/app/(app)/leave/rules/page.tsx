import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import {
  getOrgUnitsForRules,
  getOverlapRules,
  getUnitEmployees,
} from "@/server/actions/leave-rules";
import { requirePermission } from "@/lib/rbac";
import { OverlapRulesClient } from "./_components/OverlapRulesClient";

interface Props {
  searchParams: Promise<{ unitId?: string }>;
}

export default async function LeaveRulesPage({ searchParams }: Props) {
  try {
    await requirePermission("leave:manage");
  } catch {
    redirect("/forbidden");
  }

  const { unitId } = await searchParams;

  const [units, rules, employees] = await Promise.all([
    getOrgUnitsForRules(),
    unitId ? getOverlapRules(unitId) : Promise.resolve(null),
    unitId ? getUnitEmployees(unitId) : Promise.resolve([]),
  ]);

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="Амралтын давхцлын дүрэм"
        description="Нэгж бүрт зэрэг амрах дээд тоо болон зөрчилдөх хосыг тохируулна."
      />
      <OverlapRulesClient
        units={units}
        selectedUnitId={unitId ?? null}
        rules={rules}
        employees={employees}
      />
    </div>
  );
}
