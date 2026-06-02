"use client";

import { useRouter, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { DashboardFilterOptions } from "@/server/actions/dashboard";

const PERIOD_LABEL: Record<string, string> = {
  yearly: "Жилийн",
  quarterly: "Улирлын",
  monthly: "Сарын",
};

type ActiveTab = "all" | "plan" | "meeting";

interface Props {
  plans: DashboardFilterOptions["plans"];
  meetings: DashboardFilterOptions["meetings"];
  canViewPlans: boolean;
  canViewMeetings: boolean;
  currentPlanId?: string;
  currentMeetingId?: string;
}

export function DashboardFilterBar({
  plans,
  meetings,
  canViewPlans,
  canViewMeetings,
  currentPlanId,
  currentMeetingId,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();

  const activeTab: ActiveTab = currentPlanId ? "plan" : currentMeetingId ? "meeting" : "all";

  function navigate(params: Record<string, string>) {
    const q = new URLSearchParams(params).toString();
    router.push(q ? `${pathname}?${q}` : pathname);
  }

  function handleTabClick(tab: ActiveTab) {
    if (tab === "all") {
      navigate({});
    } else if (tab === "plan") {
      const first = plans[0];
      if (first) navigate({ planId: first.id });
    } else {
      const first = meetings[0];
      if (first) navigate({ meetingId: first.id });
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* Tab buttons */}
      <div className="inline-flex items-center rounded-lg border border-border bg-muted p-1 gap-0.5">
        <TabButton active={activeTab === "all"} onClick={() => handleTabClick("all")}>
          Бүгд
        </TabButton>
        {canViewPlans && (
          <TabButton active={activeTab === "plan"} onClick={() => handleTabClick("plan")}>
            Төлөвлөгөөгөөр
          </TabButton>
        )}
        {canViewMeetings && (
          <TabButton active={activeTab === "meeting"} onClick={() => handleTabClick("meeting")}>
            Хурлаар
          </TabButton>
        )}
      </div>

      {/* Plan selector */}
      {activeTab === "plan" && (
        plans.length === 0 ? (
          <p className="text-sm text-muted-foreground">Идэвхтэй төлөвлөгөө байхгүй байна.</p>
        ) : (
          <select
            value={currentPlanId ?? ""}
            onChange={(e) => { if (e.target.value) navigate({ planId: e.target.value }); }}
            className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-ring min-w-[220px]"
          >
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {PERIOD_LABEL[p.periodType] ?? p.periodType} {p.periodYear} — {p.title}
              </option>
            ))}
          </select>
        )
      )}

      {/* Meeting selector */}
      {activeTab === "meeting" && (
        meetings.length === 0 ? (
          <p className="text-sm text-muted-foreground">Хурал байхгүй байна.</p>
        ) : (
          <select
            value={currentMeetingId ?? ""}
            onChange={(e) => { if (e.target.value) navigate({ meetingId: e.target.value }); }}
            className="rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-ring min-w-[220px]"
          >
            {meetings.map((m) => (
              <option key={m.id} value={m.id}>
                {m.meetingDate}{m.meetingNo ? ` (${m.meetingNo})` : ""} — {m.title}
              </option>
            ))}
          </select>
        )
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
        active
          ? "bg-background text-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground hover:bg-background/50",
      )}
    >
      {children}
    </button>
  );
}
