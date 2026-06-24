import { getMyLeaveEntitlement, getMyLeaveRequests } from "@/server/actions/annual-leave";
import { LeavePageClient } from "./_components/LeavePageClient";

export default async function LeavePage() {
  const [info, requests] = await Promise.all([
    getMyLeaveEntitlement(),
    getMyLeaveRequests(),
  ]);

  return <LeavePageClient info={info} requests={requests} />;
}
