import { PageHeader } from "@/components/shared";
import { getSessionOrgId, guard, requirePermission } from "@/lib/rbac";
import { ubToday } from "@/lib/utils/tz";
import { policyFormOptions } from "../_components/form-options";
import { PolicyForm } from "../_components/PolicyForm";

export default async function NewPolicyPage() {
  await guard(requirePermission("policy:manage"));
  const options = await policyFormOptions(await getSessionOrgId());
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Журам нэмэх" description="Эхлээд ноорог болж хадгалагдана. Нийтэлсний дараа ажилтнуудад харагдана."
        breadcrumbs={[{ label: "Дүрэм, журам", href: "/policies" }, { label: "Журам нэмэх" }]} />
      <PolicyForm part="all" firstVersion options={options}
        info={{ title: "", code: "", category: "", ackDays: "7", everyone: true, unitIds: [], positionIds: [], includeSubunits: true }}
        version={{ body: "", fileUrl: "", fileName: "", changeNote: "", effectiveDate: ubToday(), requiresAck: true }} />
    </div>
  );
}
