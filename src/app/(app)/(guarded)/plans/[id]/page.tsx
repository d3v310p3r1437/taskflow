import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requireSession } from "@/lib/rbac";
import { getPlan, getPlanAssignableUsers, getPlanPageInfo } from "@/server/actions/plans";
import { PlanDetailView } from "../_components/PlanDetailView";
import { PlansLiveRefresh } from "../_components/PlansLiveRefresh";

export const metadata = { title: "Төлөвлөгөө" };

export default async function PlanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const res = await getPlan(id);
  if (!res.ok) {
    if (res.error === "Эрх хүрэлцэхгүй байна.") redirect("/forbidden");
    notFound();
  }
  const plan = res.data;
  const [usersRes, infoRes] = plan.canManage
    ? await Promise.all([getPlanAssignableUsers(plan.id), getPlanPageInfo()])
    : [null, null];

  return (
    <div className="space-y-6">
      <PageHeader
        title={plan.title}
        breadcrumbs={[{ label: "Төлөвлөгөө", href: "/plans?tab=plans" }, { label: plan.title }]}
      />
      <PlansLiveRefresh />
      <PlanDetailView
        plan={plan}
        users={usersRes?.ok ? usersRes.data : []}
        units={infoRes?.ok ? infoRes.data.units : []}
        canOrgLevel={infoRes?.ok ? infoRes.data.canManageOrg : false}
      />
    </div>
  );
}
