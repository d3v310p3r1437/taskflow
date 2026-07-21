"use client";

import { useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { EmptyState } from "@/components/shared";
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
    <div className="overflow-x-auto">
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
                {row.rejectedCount > 0 ? (
                  <span className="text-red-600 dark:text-red-400">{row.rejectedCount}</span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="px-4 py-3 text-right hidden md:table-cell">
                {row.inProgressCount > 0 ? (
                  <span className="text-amber-600 dark:text-amber-400">{row.inProgressCount}</span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="px-4 py-3 text-right">
                {row.completionRate === null ? (
                  <span className="text-muted-foreground text-xs">—</span>
                ) : (
                  <span
                    className={`font-semibold ${
                      row.completionRate >= 90
                        ? "text-green-600 dark:text-green-400"
                        : row.completionRate >= 70
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {row.completionRate.toFixed(1)}%
                  </span>
                )}
              </td>
              <td className="px-4 py-3 text-right text-muted-foreground text-xs hidden lg:table-cell">
                {row.avgCompletionMs !== null ? msToHours(row.avgCompletionMs) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
