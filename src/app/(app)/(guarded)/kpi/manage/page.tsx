import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requirePermission } from "@/lib/rbac";
import { listKpiDefinitions, getKpiScopeOptions } from "@/server/actions/kpi";
import { KpiManageClient } from "./_components/KpiManageClient";

export const metadata = { title: "KPI тохиргоо" };

export default async function KpiManagePage() {
  try {
    await requirePermission("kpi:manage");
  } catch {
    redirect("/forbidden");
  }

  const [defsRes, scope] = await Promise.all([
    listKpiDefinitions(),
    getKpiScopeOptions(),
  ]);
  const definitions = defsRes.ok ? defsRes.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="KPI тохиргоо"
        description="KPI зорилт тодорхойлох, автомат эх сурвалж холбох, гараар утга оруулах"
      />
      <KpiManageClient definitions={definitions} scope={scope} />
    </div>
  );
}
