"use client";

import { useRouter } from "next/navigation";
import { LeaveEntitlementCard } from "./LeaveEntitlementCard";
import { RequestLeaveDialog } from "./RequestLeaveDialog";
import { MyLeaveRequestsTable } from "./MyLeaveRequestsTable";
import type { LeaveEntitlementInfo, LeaveRequestRow } from "@/server/actions/annual-leave";

interface Props {
  info:     LeaveEntitlementInfo;
  requests: LeaveRequestRow[];
}

export function LeavePageClient({ info, requests }: Props) {
  const router = useRouter();

  function refresh() {
    router.refresh();
  }

  const isEligible = !info.eligibilityError;

  return (
    <div className="space-y-6">
      {/* PC-15: the page header lives in /leave/page.tsx; the request action stays with «Миний амралт» */}
      <div className="flex justify-end">
        {isEligible ? (
            <RequestLeaveDialog
              remainingDays={info.remainingDays}
              orgHolidays={info.orgHolidays}
              onSuccess={refresh}
            />
          ) : (
            <button
              disabled
              title={info.eligibilityError}
              className="flex items-center gap-2 rounded-lg bg-muted px-4 py-2 text-sm font-medium text-muted-foreground cursor-not-allowed"
            >
              Амралт хүсэх
            </button>
          )}
      </div>

      <LeaveEntitlementCard info={info} />

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Миний хүсэлтүүд</h3>
        <MyLeaveRequestsTable rows={requests} />
      </div>
    </div>
  );
}
