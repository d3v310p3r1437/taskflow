import { guard } from "@/lib/rbac";
import { listPendingChangeRequests } from "@/server/actions/employee-change-requests";
import { ChangeRequestsTable } from "./change-requests/ChangeRequestsTable";

export async function ChangeRequestsTab() {
  const requests = await guard(listPendingChangeRequests());

  return (
    <div className="space-y-6">
      <ChangeRequestsTable requests={requests} />
    </div>
  );
}
