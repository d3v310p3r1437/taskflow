"use client";

import Link from "next/link";
import { DataCardField, DataTable, type ColumnDef } from "@/components/shared";
import type { TripRow } from "@/lib/trips/core";
import { TripStatusBadge } from "./TripStatusBadge";

type Row = TripRow & { memberNames: string } & Record<string, unknown>;

const period = (r: Row) => (r.startDate === r.endDate ? r.startDate : `${r.startDate} – ${r.endDate}`);
const Destination = ({ row }: { row: Row }) => (
  <Link href={`/trips/${row.id}`} className="font-medium text-foreground underline-offset-4 hover:text-primary hover:underline">{row.destination}</Link>
);

const COLUMNS: ColumnDef<Row>[] = [
  { key: "destination", header: "Очих газар", sortable: true, render: (r) => <Destination row={r} /> },
  { key: "startDate", header: "Хугацаа", sortable: true, render: period },
  { key: "memberNames", header: "Явах хүмүүс" },
  { key: "requesterName", header: "Хүсэлт гаргасан", sortable: true },
  { key: "status", header: "Төлөв", sortable: true, render: (r) => <TripStatusBadge status={r.status} overdue={r.reportOverdue} /> },
];

export function TripsTable({ rows, emptyTitle }: { rows: TripRow[]; emptyTitle: string }) {
  const data = rows.map((r) => ({ ...r, memberNames: r.members.map((m) => m.name).join(", ") })) as Row[];
  return (
    <DataTable<Row>
      columns={COLUMNS} data={data} rowKey="id" pageSize={15}
      searchKeys={["destination", "memberNames", "requesterName"]} searchPlaceholder="Газар, ажилтнаар хайх..."
      emptyTitle={emptyTitle}
      renderMobileCard={(r) => (
        <>
          <div className="flex items-start justify-between gap-2">
            <Destination row={r} />
            <TripStatusBadge status={r.status} overdue={r.reportOverdue} />
          </div>
          <div className="mt-3 border-t border-border pt-1">
            <DataCardField label="Хугацаа">{period(r)}</DataCardField>
            <DataCardField label="Явах хүмүүс">{r.memberNames}</DataCardField>
            <DataCardField label="Хүсэлт гаргасан">{r.requesterName}</DataCardField>
          </div>
        </>
      )}
    />
  );
}
