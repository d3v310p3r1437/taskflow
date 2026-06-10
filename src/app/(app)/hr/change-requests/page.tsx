import { guard } from "@/lib/rbac";
import { listPendingChangeRequests } from "@/server/actions/employee-change-requests";
import { PageHeader } from "@/components/shared";
import { ChangeRequestsTable } from "./_components/ChangeRequestsTable";

export default async function ChangeRequestsPage() {
  const requests = await guard(listPendingChangeRequests());

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="Өөрчлөлтийн хүсэлт"
        description="Ажилтнуудын холбоо болон хаяг мэдээлэл өөрчлөх хүсэлтүүд"
        breadcrumbs={[
          { label: "Хүний нөөц", href: "/hr" },
          { label: "Өөрчлөлтийн хүсэлт" },
        ]}
      />
      <ChangeRequestsTable requests={requests} />
    </div>
  );
}
