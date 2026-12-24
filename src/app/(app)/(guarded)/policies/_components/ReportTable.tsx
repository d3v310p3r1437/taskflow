"use client";

import { DataCardField, DataTable, type ColumnDef } from "@/components/shared";
import type { ReportRow } from "@/lib/policies/core";
import { AckBadge } from "./badges";

type Row = ReportRow & Record<string, unknown>;
const acked = (r: Row) => (r.ackedAt ? `${r.ackedAt} (${r.ackedVersionNo}-р хувилбар)` : "—");
const COLUMNS: ColumnDef<Row>[] = [
  { key: "name", header: "Ажилтан", sortable: true },
  { key: "unit", header: "Нэгж", sortable: true },
  { key: "status", header: "Төлөв", sortable: true, render: (r) => <AckBadge status={r.status} /> },
  { key: "dueDate", header: "Танилцах хугацаа", sortable: true, render: (r) => r.dueDate ?? "—" },
  { key: "ackedAt", header: "Танилцсан", sortable: true, render: acked },
];

export function ReportTable({ rows }: { rows: ReportRow[] }) {
  return (
    <DataTable<Row> columns={COLUMNS} data={rows as Row[]} rowKey="userId" pageSize={25}
      searchKeys={["name", "unit"]} searchPlaceholder="Ажилтан, нэгжээр хайх..." emptyTitle="Хамаарах ажилтан алга"
      renderMobileCard={(r) => (
        <>
          <div className="flex items-start justify-between gap-2"><span className="font-medium">{r.name}</span><AckBadge status={r.status} /></div>
          <div className="mt-3 border-t border-border pt-1">
            <DataCardField label="Нэгж">{r.unit}</DataCardField>
            <DataCardField label="Танилцах хугацаа">{r.dueDate ?? "—"}</DataCardField>
            <DataCardField label="Танилцсан">{acked(r)}</DataCardField>
          </div>
        </>
      )} />
  );
}
