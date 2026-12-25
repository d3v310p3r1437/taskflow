"use client";

import Link from "next/link";
import { DataCardField, DataTable, StatusBadge, type ColumnDef } from "@/components/shared";
import { HSE_INSPECTION_STATUS_LABELS } from "@/db/schema/safety-inspections";
import type { InspectionRow } from "@/lib/safety/inspections";

type Row = InspectionRow & { problems: number } & Record<string, unknown>;
const Title = ({ row }: { row: Row }) => (
  <Link href={`/safety/inspections/${row.id}`} className="break-words font-medium text-foreground underline-offset-4 hover:text-primary hover:underline">{row.title} · {row.location}</Link>
);
const Status = ({ row }: { row: Row }) => row.status === "draft"
  ? <StatusBadge variant="warning" label={`${HSE_INSPECTION_STATUS_LABELS.draft} ${row.answered}/${row.total}`} dot />
  : <StatusBadge variant="success" label={HSE_INSPECTION_STATUS_LABELS.finished} dot />;
const Problems = ({ row }: { row: Row }) => row.status === "draft" ? <span className="text-muted-foreground">—</span>
  : <span className="whitespace-nowrap">{row.problems}{row.unhandled > 0 && <span className="text-danger-emphasis"> (арга хэмжээгүй {row.unhandled})</span>}</span>;

const COLUMNS: ColumnDef<Row>[] = [
  { key: "title", header: "Үзлэг", sortable: true, render: (r) => <Title row={r} /> },
  { key: "unit", header: "Нэгж", sortable: true, render: (r) => r.unit ?? "—" },
  { key: "inspectedOn", header: "Огноо", sortable: true, render: (r) => <span className="whitespace-nowrap">{r.inspectedOn}</span> },
  { key: "inspector", header: "Үзлэг хийсэн", sortable: true },
  { key: "problems", header: "Зөрчил", sortable: true, render: (r) => <Problems row={r} /> },
  { key: "status", header: "Төлөв", sortable: true, render: (r) => <Status row={r} /> },
];

export function InspectionTable({ rows }: { rows: InspectionRow[] }) {
  return (
    <DataTable<Row> columns={COLUMNS} data={rows.map((r) => ({ ...r, problems: r.score.no })) as Row[]} rowKey="id" pageSize={20}
      searchKeys={["title", "location", "unit", "inspector"]} searchPlaceholder="Хуудас, газар, нэгж, хүнээр хайх..." emptyTitle="Үзлэг бүртгээгүй байна"
      renderMobileCard={(r) => (
        <>
          <div className="space-y-2"><Title row={r} /><div><Status row={r} /></div></div>
          <div className="mt-3 border-t border-border pt-1">
            <DataCardField label="Нэгж">{r.unit ?? "—"}</DataCardField>
            <DataCardField label="Огноо">{r.inspectedOn}</DataCardField>
            <DataCardField label="Үзлэг хийсэн">{r.inspector}</DataCardField>
            <DataCardField label="Зөрчил"><Problems row={r} /></DataCardField>
          </div>
        </>
      )} />
  );
}
