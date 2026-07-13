"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Inbox, Send } from "lucide-react";
import { StatusBadge } from "@/components/shared";
import { formatDateTime } from "@/lib/utils/format";
import type { RequestListItem } from "@/server/actions/service-requests";
import {
  SERVICE_REQUEST_STATUS_LABELS,
  SERVICE_REQUEST_PRIORITY_LABELS,
  type ServiceRequestStatus,
  type ServiceRequestPriority,
} from "@/db/schema/service-requests";

type Tab = "assigned" | "sent";

const STATUS_VARIANT: Record<ServiceRequestStatus, "info" | "warning" | "success" | "danger"> = {
  new:         "info",
  in_progress: "warning",
  completed:   "success",
  rejected:    "danger",
};

const PRIORITY_VARIANT: Record<ServiceRequestPriority, "danger" | "neutral" | "info"> = {
  urgent: "danger",
  normal: "neutral",
  low:    "info",
};

interface Props {
  assignedItems: RequestListItem[];
  sentItems:     RequestListItem[];
  unreadCount:   number;
  defaultTab?:   Tab;
}

function PersonInfo({
  lastName, firstName, avatar,
}: { lastName: string; firstName: string; avatar: string | null }) {
  const initials = `${lastName.charAt(0)}${firstName.charAt(0)}`.toUpperCase();
  return (
    <div className="flex items-center gap-2 min-w-0">
      {avatar ? (
        <img src={avatar} alt={initials} className="h-7 w-7 shrink-0 rounded-full object-cover" />
      ) : (
        <div className="h-7 w-7 shrink-0 rounded-full bg-primary/20 flex items-center justify-center text-[11px] font-semibold text-primary">
          {initials}
        </div>
      )}
      <span className="truncate text-sm">{lastName}.{firstName.charAt(0)}</span>
    </div>
  );
}

function RequestTable({ items, showRequester }: { items: RequestListItem[]; showRequester: boolean }) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
        <Inbox className="h-10 w-10 opacity-30" />
        <p className="text-sm">Хүсэлт байхгүй байна.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/40">
            <th className="px-4 py-3 text-left font-semibold text-muted-foreground">Гарчиг</th>
            <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden sm:table-cell">
              {showRequester ? "Илгээгч" : "Хүлээн авагч"}
            </th>
            <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden md:table-cell">Ач холбогдол</th>
            <th className="px-4 py-3 text-left font-semibold text-muted-foreground">Төлөв</th>
            <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden lg:table-cell">Огноо</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((item) => {
            const statusKey = item.status as ServiceRequestStatus;
            const prioKey   = item.priority as ServiceRequestPriority;
            const isNew     = item.status === "new";
            return (
              <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                <td className="px-4 py-3">
                  <Link href={`/requests/${item.id}`} className="hover:text-primary transition-colors">
                    <span className={isNew ? "font-semibold" : ""}>{item.title}</span>
                    {isNew && (
                      <span className="ml-2 inline-block h-1.5 w-1.5 rounded-full bg-primary align-middle" />
                    )}
                  </Link>
                </td>
                <td className="px-4 py-3 hidden sm:table-cell">
                  {showRequester ? (
                    <PersonInfo
                      lastName={item.requesterLastName}
                      firstName={item.requesterFirstName}
                      avatar={item.requesterAvatar}
                    />
                  ) : (
                    <PersonInfo
                      lastName={item.assigneeLastName}
                      firstName={item.assigneeFirstName}
                      avatar={item.assigneeAvatar}
                    />
                  )}
                </td>
                <td className="px-4 py-3 hidden md:table-cell">
                  <StatusBadge
                    variant={PRIORITY_VARIANT[prioKey] ?? "neutral"}
                    label={SERVICE_REQUEST_PRIORITY_LABELS[prioKey] ?? item.priority}
                  />
                </td>
                <td className="px-4 py-3">
                  <StatusBadge
                    variant={STATUS_VARIANT[statusKey] ?? "neutral"}
                    label={SERVICE_REQUEST_STATUS_LABELS[statusKey] ?? item.status}
                    dot={isNew}
                  />
                </td>
                <td className="px-4 py-3 hidden lg:table-cell text-muted-foreground text-xs">
                  {formatDateTime(item.createdAt)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function RequestListClient({ assignedItems, sentItems, unreadCount, defaultTab = "assigned" }: Props) {
  const [tab, setTab] = useState<Tab>(defaultTab);

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex gap-1 rounded-lg border border-border bg-muted/40 p-1 w-fit">
        <button
          onClick={() => setTab("assigned")}
          className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
            tab === "assigned"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Inbox className="h-4 w-4" />
          Ирсэн
          {unreadCount > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>
        <button
          onClick={() => setTab("sent")}
          className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
            tab === "sent"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Send className="h-4 w-4" />
          Илгээсэн
          <span className="text-muted-foreground text-xs">({sentItems.length})</span>
        </button>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
        {tab === "assigned" ? (
          <RequestTable items={assignedItems} showRequester={true} />
        ) : (
          <RequestTable items={sentItems} showRequester={false} />
        )}
      </div>
    </div>
  );
}
