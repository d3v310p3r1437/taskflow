"use client";

import Link from "next/link";
import { DataCardField, DataTable, type ColumnDef } from "@/components/shared";
import { HSE_KIND_LABELS } from "@/db/schema/safety";
import type { SafetyListRow } from "@/lib/safety/core";
import { ReportStatusBadge, SeverityBadge } from "./badges";

type Row = SafetyListRow & { kindLabel: string } & Record<string, unknown>;
const Title = ({ row }: { row: Row }) => (
  <Link href={`/safety/${row.id}`} className="font-medium text-foreground underline-offset-4 hover:text-primary hover:underline">
    <span className="whitespace-nowrap">{row.number}</span> · {row.location}
  </Link>
);
const Open = ({ row }: { row: Row }) => row.openActions === 0
  ? <span className="text-muted-foreground">—</span>
  : <span className="whitespace-nowrap">{row.openActions}{row.overdueActions > 0 && <span className="text-danger-emphasis"> (хэтэрсэн {row.overdueActions})</span>}</span>;

const COLUMNS: ColumnDef<Row>[] = [
  { key: "number", header: "Мэдээлэл", sortable: true, render: (r) => <Title row={r} /> },
  { key: "kindLabel", header: "Төрөл", sortable: true },
  { key: "severity", header: "Эрсдэлийн түвшин", render: (r) => <SeverityBadge severity={r.severity} /> },
  { key: "unit", header: "Нэгж", sortable: true, render: (r) => r.unit ?? "—" },
  { key: "occurredOn", header: "Болсон", sortable: true, render: (r) => <span className="whitespace-nowrap">{r.occurredOn}</span> },
  { key: "openActions", header: "Дуусаагүй арга хэмжээ", sortable: true, render: (r) => <Open row={r} /> },
  { key: "status", header: "Төлөв", sortable: true, render: (r) => <ReportStatusBadge status={r.status} /> },
];
/** The reporter sees no actions, so no count of them either. */
const OWN_COLUMNS = COLUMNS.filter((c) => c.key !== "openActions");

export function SafetyTable({ rows, emptyTitle, own }: { rows: SafetyListRow[]; emptyTitle: string; own: boolean }) {
  const data = rows.map((r) => ({ ...r, kindLabel: HSE_KIND_LABELS[r.kind] })) as Row[];
  return (
    <DataTable<Row> columns={own ? OWN_COLUMNS : COLUMNS} data={data} rowKey="id" pageSize={20}
      searchKeys={["number", "location", "unit", "kindLabel"]} searchPlaceholder="Дугаар, газар, нэгжээр хайх..." emptyTitle={emptyTitle}
      renderMobileCard={(r) => (
        <>
          <div className="space-y-2"><Title row={r} /><div className="flex flex-wrap gap-1"><ReportStatusBadge status={r.status} /></div></div>
          <div className="mt-3 border-t border-border pt-1">
            <DataCardField label="Төрөл">{r.kindLabel}</DataCardField>
            <DataCardField label="Эрсдэлийн түвшин"><SeverityBadge severity={r.severity} /></DataCardField>
            <DataCardField label="Нэгж">{r.unit ?? "—"}</DataCardField>
            <DataCardField label="Болсон">{r.occurredOn}</DataCardField>
            {!own && <DataCardField label="Дуусаагүй арга хэмжээ"><Open row={r} /></DataCardField>}
          </div>
        </>
      )} />
  );
}
