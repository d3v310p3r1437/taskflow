import { PageHeader } from "@/components/shared";
import {
  getOrgUnitsForRules,
  getOverlapRules,
  getUnitEmployees,
  getLeaveGapMonths,
} from "@/server/actions/leave-rules";
import { guard } from "@/lib/rbac";
import { OverlapRulesClient } from "./_components/OverlapRulesClient";
import { LeaveGapSetting } from "./_components/LeaveGapSetting";

interface Props {
  searchParams: Promise<{ unitId?: string }>;
}

export default async function LeaveRulesPage({ searchParams }: Props) {

  const { unitId } = await searchParams;

  // SEC-002: guard the whole Promise.all so an unguarded sibling can't win the race with a 500.
  const [units, rules, employees, gap] = await guard(Promise.all([
    getOrgUnitsForRules(),
    unitId ? getOverlapRules(unitId) : Promise.resolve(null),
    unitId ? getUnitEmployees(unitId) : Promise.resolve([]),
    getLeaveGapMonths(),
  ]));

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="Амралтын давхцлын дүрэм"
        description="Нэгж бүрт зэрэг амрах дээд тоо болон зөрчилдөх хосыг тохируулна."
      />
      <LeaveGapSetting months={gap.months} canEdit={gap.canEdit} />
      <OverlapRulesClient
        units={units}
        selectedUnitId={unitId ?? null}
        rules={rules}
        employees={employees}
      />
    </div>
  );
}
