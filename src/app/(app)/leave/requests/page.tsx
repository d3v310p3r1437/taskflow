import { guard } from "@/lib/rbac";
import { listLeaveRequests } from "@/server/actions/annual-leave";
import { PageHeader } from "@/components/shared";
import { LeaveRequestsTable } from "./_components/LeaveRequestsTable";

export default async function LeaveRequestsPage() {
  const requests = await guard(listLeaveRequests());

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader
        title="Амралтын хүсэлтүүд"
        description="Ажилтнуудын ээлжийн амралтын хүсэлтийг хянаж, шийдвэрлэнэ үү"
        breadcrumbs={[
          { label: "Ээлжийн амралт", href: "/leave" },
          { label: "Хүсэлтүүд" },
        ]}
      />
      <LeaveRequestsTable rows={requests} />
    </div>
  );
}
