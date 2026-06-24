import { guard } from "@/lib/rbac";
import { getSafetyBriefings } from "@/server/actions/daily-briefing";
import { PageHeader } from "@/components/shared";
import { SafetyBriefingsClient } from "./_components/SafetyBriefingsClient";

export default async function SafetyBriefingsPage() {
  const { units, briefings } = await guard(getSafetyBriefings());

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="ХАБЭА аюулгүй ажиллагааны заавар"
        description="Нэгж бүрийн аюулгүй ажиллагааны зааврыг оруул. Ажилтнууд нэвтрэх бүрт харна."
      />
      <SafetyBriefingsClient units={units} briefings={briefings} />
    </div>
  );
}
