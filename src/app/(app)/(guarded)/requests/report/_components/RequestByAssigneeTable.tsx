"use client";

import { useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { EmptyState, DataCardField } from "@/components/shared";
import { formatShortName } from "@/lib/utils/format-short-name";
import type { RequestReportAssigneeRow } from "@/server/actions/service-requests";

type SortKey = "received" | "completed" | "rejected" | "rate" | "avgTime";
type SortDir = "asc" | "desc";

function msToHours(ms: number): string {
  const h = ms / 1000 / 60 / 60;
  if (h < 24) return `${h.toFixed(1)} ц`;
  const d = h / 24;
  return `${d.toFixed(1)} өдөр`;
}

// Тоо / гүйцэтгэлийн хувь — хүснэгт ба картад ижил.
function renderCount(n: number, colorClass: string) {
  return n > 0
    ? <span className={colorClass}>{n}</span>
    : <span className="text-muted-foreground">—</span>;
}

function renderRate(rate: number | null) {
  if (rate === null) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <span
      className={`font-semibold ${
        rate >= 90
          ? "text-green-600 dark:text-green-400"
          : rate >= 70
          ? "text-amber-600 dark:text-amber-400"
          : "text-red-600 dark:text-red-400"
      }`}
    >
      {rate.toFixed(1)}%
    </span>
  );
}

interface Props {
  rows: RequestReportAssigneeRow[];
}

export function RequestByAssigneeTable({ rows }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("received");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  const sorted = [...rows].sort((a, b) => {
    let av: number, bv: number;
    switch (sortKey) {
      case "received":  av = a.receivedCount;   bv = b.receivedCount;   break;
      case "completed": av = a.completedCount;  bv = b.completedCount;  break;
      case "rejected":  av = a.rejectedCount;   bv = b.rejectedCount;   break;
      case "rate":      av = a.completionRate ?? -1;   bv = b.completionRate ?? -1;   break;
      case "avgTime":   av = a.avgCompletionMs ?? -1;  bv = b.avgCompletionMs ?? -1;  break;
    }
    return sortDir === "desc" ? bv - av : av - bv;
  });

  if (sorted.length === 0) {
    return <EmptyState title="Өгөгдөл байхгүй" description="Шүүлтэд тохирох хүсэлт байхгүй байна." />;
  }

  function SortBtn({ col }: { col: SortKey }) {
    return (
      <button
        onClick={() => handleSort(col)}
        className="ml-1 inline-flex items-center opacity-50 hover:opacity-100 transition-opacity"
      >
        <ArrowUpDown className="h-3 w-3" />
      </button>
    );
  }

  return (
    <>
    {/* Mobile: карт (<md) — идэвхтэй эрэмбийн дарааллаар */}
    <div className="md:hidden divide-y divide-border">
      {sorted.map((row) => (
        <div key={row.assigneeId} className="p-4">
          <p className="text-sm font-semibold text-foreground">{formatShortName(row.lastName, row.firstName)}</p>
          <div className="mt-2 border-t border-border pt-1">
            <DataCardField label="Ирсэн">{row.receivedCount}</DataCardField>
            <DataCardField label="Гүйцэтгэсэн">
              <span className="font-semibold text-green-600 dark:text-green-400">{row.completedCount}</span>
            </DataCardField>
            <DataCardField label="Татгалзсан">{renderCount(row.rejectedCount, "text-red-600 dark:text-red-400")}</DataCardField>
            <DataCardField label="Дуусаагүй">{renderCount(row.inProgressCount, "text-amber-600 dark:text-amber-400")}</DataCardField>
            <DataCardField label="Гүйцэтгэл%">{renderRate(row.completionRate)}</DataCardField>
            <DataCardField label="Дундаж хугацаа">{row.avgCompletionMs !== null ? msToHours(row.avgCompletionMs) : "—"}</DataCardField>
          </div>
        </div>
      ))}
    </div>

    {/* Хүснэгт (md-с дээш) */}
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/40">
            <th className="px-4 py-3 text-left font-semibold text-muted-foreground">Ажилтан</th>
            <th className="px-4 py-3 text-right font-semibold text-muted-foreground">
              Ирсэн <SortBtn col="received" />
            </th>
            <th className="px-4 py-3 text-right font-semibold text-muted-foreground">
              Гүйцэтгэсэн <SortBtn col="completed" />
            </th>
            <th className="px-4 py-3 text-right font-semibold text-muted-foreground hidden sm:table-cell">
              Татгалзсан <SortBtn col="rejected" />
            </th>
            <th className="px-4 py-3 text-right font-semibold text-muted-foreground hidden md:table-cell">
              Дуусаагүй
            </th>
            <th className="px-4 py-3 text-right font-semibold text-muted-foreground">
              Гүйцэтгэл% <SortBtn col="rate" />
            </th>
            <th className="px-4 py-3 text-right font-semibold text-muted-foreground hidden lg:table-cell">
              Дундаж хугацаа <SortBtn col="avgTime" />
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sorted.map((row) => (
            <tr key={row.assigneeId} className="hover:bg-muted/30 transition-colors">
              <td className="px-4 py-3 font-medium text-foreground">
                {formatShortName(row.lastName, row.firstName)}
              </td>
              <td className="px-4 py-3 text-right text-foreground">{row.receivedCount}</td>
              <td className="px-4 py-3 text-right">
                <span className="font-semibold text-green-600 dark:text-green-400">
                  {row.completedCount}
                </span>
              </td>
              <td className="px-4 py-3 text-right hidden sm:table-cell">
                {renderCount(row.rejectedCount, "text-red-600 dark:text-red-400")}
              </td>
              <td className="px-4 py-3 text-right hidden md:table-cell">
                {renderCount(row.inProgressCount, "text-amber-600 dark:text-amber-400")}
              </td>
              <td className="px-4 py-3 text-right">
                {renderRate(row.completionRate)}
              </td>
              <td className="px-4 py-3 text-right text-muted-foreground text-xs hidden lg:table-cell">
                {row.avgCompletionMs !== null ? msToHours(row.avgCompletionMs) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}
