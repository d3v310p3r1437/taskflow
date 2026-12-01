"use client";

import { useState, useTransition } from "react";
import { Search } from "lucide-react";
import { getRequestReport } from "@/server/actions/service-requests";
import { RequestMetricCards } from "./RequestMetricCards";
import { RequestByAssigneeTable } from "./RequestByAssigneeTable";
import { RequestTrendChart } from "./RequestTrendChart";
import { RequestPriorityChart } from "./RequestPriorityChart";
import type { RequestReportData } from "@/server/actions/service-requests";
import { toast } from "sonner";

const SCOPE_LABEL: Record<"org" | "unit" | "self", string> = {
  org:  "Байгууллагын нэгдсэн тайлан",
  unit: "Нэгжийн тайлан",
  self: "Миний гүйцэтгэлийн статистик",
};

interface Props {
  initial: RequestReportData;
}

export function RequestReportClient({ initial }: Props) {
  const [data,        setData]        = useState<RequestReportData>(initial);
  const [startDate,   setStartDate]   = useState("");
  const [endDate,     setEndDate]     = useState("");
  const [isPending,   startTransition] = useTransition();

  function apply() {
    startTransition(async () => {
      const result = await getRequestReport({
        startDate: startDate || undefined,
        endDate:   endDate   || undefined,
      });
      if (result.ok) setData(result.data);
      else toast.error(result.error);
    });
  }

  function reset() {
    setStartDate("");
    setEndDate("");
    startTransition(async () => {
      const result = await getRequestReport();
      if (result.ok) setData(result.data);
      else toast.error(result.error);
    });
  }

  const hasFilter = startDate !== "" || endDate !== "";
  const isSelf    = data.scope === "self";

  return (
    <div className="space-y-6">
      {/* Scope notice */}
      <div className="rounded-lg border border-border bg-muted/30 px-4 py-2.5 text-sm text-muted-foreground">
        {SCOPE_LABEL[data.scope]}
        {isSelf && (
          <span className="ml-1">— хүлээн авагчийн хувьд таны статистик.</span>
        )}
      </div>

      {/* Date filter bar */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Эхлэх огноо</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Дуусах огноо</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <button
          onClick={apply}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-60"
        >
          <Search className="h-4 w-4" />
          Хайх
        </button>
        {hasFilter && (
          <button
            onClick={reset}
            disabled={isPending}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors disabled:opacity-60"
          >
            Цэвэрлэх
          </button>
        )}
        {isPending && (
          <span className="text-xs text-muted-foreground animate-pulse">Уншиж байна...</span>
        )}
      </div>

      {/* Metric cards */}
      <RequestMetricCards metrics={data.metrics} scope={data.scope} />

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Сараар</h3>
          <p className="mb-4 text-xs text-muted-foreground">
            {isSelf
              ? "Таны хүлээн авсан, гүйцэтгэсэн, татгалзсан хүсэлт сараар."
              : "Ирсэн (үүсгэсэн огноо), гүйцэтгэсэн (дуусгасан огноо), татгалзсан (татгалзсан огноо) — сараар."}
          </p>
          <RequestTrendChart data={data.byMonth} />
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Ач холбогдлоор</h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Ирсэн хүсэлтийн ач холбогдлын хуваарилалт.
          </p>
          <RequestPriorityChart data={data.byPriority} />
        </div>
      </div>

      {/* Assignee table — org / unit scope only */}
      {!isSelf && (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border">
            <h3 className="text-sm font-semibold text-foreground">Ажилтнаар</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Хүсэлт хүлээн авсан ажилтан тус бүрийн гүйцэтгэл.
              <span className="ml-1 text-muted-foreground">
                Гүйцэтгэсэн тоо = дуусгасан огноогоор. Шийдвэрлэлт% = тухайн хугацаанд ирсэн хүсэлтийн cohort.
              </span>
            </p>
          </div>
          <RequestByAssigneeTable rows={data.byAssignee} />
        </div>
      )}
    </div>
  );
}
