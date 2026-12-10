"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Inbox, Send, Search, X, BarChart2, Layers } from "lucide-react";
import { StatusBadge, DataCardField } from "@/components/shared";
import { formatDateTime } from "@/lib/utils/format";
import { formatShortName } from "@/lib/utils/format-short-name";
import type { RequestListItem } from "@/server/actions/service-requests";
import {
  SERVICE_REQUEST_STATUS_LABELS,
  SERVICE_REQUEST_PRIORITY_LABELS,
  SERVICE_REQUEST_STATUSES,
  SERVICE_REQUEST_PRIORITIES,
  type ServiceRequestStatus,
  type ServiceRequestPriority,
} from "@/db/schema/service-requests";

type Tab = "assigned" | "sent" | "all";
type PersonMode = "requester" | "assignee" | "both";
const NO_ITEMS: RequestListItem[] = [];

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
  /** Q-28: every request of the organization (request:manage only) */
  allItems?:     RequestListItem[];
  defaultTab?:   Tab;
}

const PERSON_LABEL: Record<PersonMode, string> = {
  requester: "Илгээгч",
  assignee:  "Хүлээн авагч",
  both:      "Илгээгч → Хүлээн авагч",
};

function PersonCell({ item, mode }: { item: RequestListItem; mode: PersonMode }) {
  if (mode === "both") {
    return (
      <span className="text-sm">
        {formatShortName(item.requesterLastName, item.requesterFirstName)}
        <span className="text-muted-foreground"> → </span>
        {formatShortName(item.assigneeLastName, item.assigneeFirstName)}
      </span>
    );
  }
  return mode === "requester" ? (
    <div className="min-w-0">
      <PersonInfo lastName={item.requesterLastName} firstName={item.requesterFirstName} avatar={item.requesterAvatar} />
      {item.substituteFor && (
        <span className="mt-0.5 block text-xs text-info-emphasis">{item.substituteFor}-г орлон</span>
      )}
    </div>
  ) : (
    <PersonInfo lastName={item.assigneeLastName} firstName={item.assigneeFirstName} avatar={item.assigneeAvatar} />
  );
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
      <span className="truncate text-sm">{formatShortName(lastName, firstName)}</span>
    </div>
  );
}

function RequestTable({ items, personMode }: { items: RequestListItem[]; personMode: PersonMode }) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
        <Inbox className="h-10 w-10 opacity-30" />
        <p className="text-sm">Хүсэлт байхгүй байна.</p>
      </div>
    );
  }

  return (
    <>
    {/* Mobile: карт (<md) */}
    <div className="md:hidden divide-y divide-border">
      {items.map((item) => {
        const statusKey = item.status as ServiceRequestStatus;
        const prioKey   = item.priority as ServiceRequestPriority;
        const isNew     = item.status === "new";
        return (
          <div key={item.id} className="p-4">
            <Link href={`/requests/${item.id}`} className="transition-colors hover:text-primary">
              <span className={`text-sm text-foreground ${isNew ? "font-bold" : "font-semibold"}`}>{item.title}</span>
              {isNew && <span className="ml-2 inline-block h-1.5 w-1.5 rounded-full bg-primary align-middle" />}
            </Link>
            <div className="mt-2 border-t border-border pt-1">
              <DataCardField label={PERSON_LABEL[personMode]}>
                <PersonCell item={item} mode={personMode} />
              </DataCardField>
              <DataCardField label="Ач холбогдол">
                <StatusBadge
                  variant={PRIORITY_VARIANT[prioKey] ?? "neutral"}
                  label={SERVICE_REQUEST_PRIORITY_LABELS[prioKey] ?? item.priority}
                />
              </DataCardField>
              <DataCardField label="Төлөв">
                <StatusBadge
                  variant={STATUS_VARIANT[statusKey] ?? "neutral"}
                  label={SERVICE_REQUEST_STATUS_LABELS[statusKey] ?? item.status}
                  dot={isNew}
                />
              </DataCardField>
              <DataCardField label="Огноо">{formatDateTime(item.createdAt)}</DataCardField>
            </div>
          </div>
        );
      })}
    </div>

    {/* Хүснэгт (md-с дээш) */}
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/40">
            <th className="px-4 py-3 text-left font-semibold text-muted-foreground">Гарчиг</th>
            <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden sm:table-cell">
              {PERSON_LABEL[personMode]}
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
                  <PersonCell item={item} mode={personMode} />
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
    </>
  );
}

export function RequestListClient({
  assignedItems,
  sentItems,
  unreadCount,
  allItems,
  defaultTab = "assigned",
}: Props) {
  const [tab,            setTab]            = useState<Tab>(defaultTab);
  const [search,         setSearch]         = useState("");
  const [statusFilter,   setStatusFilter]   = useState<ServiceRequestStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState<ServiceRequestPriority | "">("");

  const activeItems = tab === "assigned" ? assignedItems : tab === "sent" ? sentItems : (allItems ?? NO_ITEMS);
  const personMode: PersonMode = tab === "assigned" ? "requester" : tab === "sent" ? "assignee" : "both";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeItems.filter((item) => {
      if (statusFilter   && item.status   !== statusFilter)   return false;
      if (priorityFilter && item.priority !== priorityFilter) return false;
      if (q) {
        const requester = `${item.requesterLastName} ${item.requesterFirstName}`;
        const assignee  = `${item.assigneeLastName} ${item.assigneeFirstName}`;
        const person = personMode === "requester" ? requester : personMode === "assignee" ? assignee : `${requester} ${assignee}`;
        if (
          !item.title.toLowerCase().includes(q) &&
          !person.toLowerCase().includes(q)
        ) return false;
      }
      return true;
    });
  }, [activeItems, search, statusFilter, priorityFilter, personMode]);

  const hasFilter = search !== "" || statusFilter !== "" || priorityFilter !== "";

  function clearFilters() {
    setSearch("");
    setStatusFilter("");
    setPriorityFilter("");
  }

  return (
    <div className="space-y-4">
      {/* Tab bar + report link */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg border border-border bg-muted/40 p-1 w-fit">
          <button
            onClick={() => setTab("assigned")}
            className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors sm:px-4 ${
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
            className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors sm:px-4 ${
              tab === "sent"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Send className="h-4 w-4" />
            Илгээсэн
            <span className="text-muted-foreground text-xs">({sentItems.length})</span>
          </button>
          {allItems && (
            <button
              onClick={() => setTab("all")}
              className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors sm:px-4 ${
                tab === "all"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Layers className="h-4 w-4" />
              Бүх хүсэлт
              <span className="text-muted-foreground text-xs">({allItems.length})</span>
            </button>
          )}
        </div>

        <Link
          href="/requests?tab=report"
          className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors"
        >
          <BarChart2 className="h-4 w-4" />
          Тайлан
        </Link>
      </div>

      {/* Search + filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Хайлт (гарчиг, нэр)..."
            className="w-full rounded-lg border border-border bg-background pl-9 pr-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <select
          aria-label="Төлөвөөр шүүх"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ServiceRequestStatus | "")}
          className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">Бүх төлөв</option>
          {SERVICE_REQUEST_STATUSES.map((s) => (
            <option key={s} value={s}>{SERVICE_REQUEST_STATUS_LABELS[s]}</option>
          ))}
        </select>

        <select
          aria-label="Ач холбогдлоор шүүх"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as ServiceRequestPriority | "")}
          className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">Бүх ач холбогдол</option>
          {SERVICE_REQUEST_PRIORITIES.map((p) => (
            <option key={p} value={p}>{SERVICE_REQUEST_PRIORITY_LABELS[p]}</option>
          ))}
        </select>

        {hasFilter && (
          <button
            onClick={clearFilters}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
            Цэвэрлэх
          </button>
        )}

        {hasFilter && (
          <span className="text-xs text-muted-foreground">
            {filtered.length} үр дүн
          </span>
        )}
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
        <RequestTable items={filtered} personMode={personMode} />
      </div>
    </div>
  );
}
