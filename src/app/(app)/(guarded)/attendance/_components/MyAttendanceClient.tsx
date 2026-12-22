"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DataTable, StatusBadge, type ColumnDef } from "@/components/shared";
import { DAY_STATUS_VARIANTS, formatMinutes } from "@/lib/attendance/labels";
import { sumRows, type AttendanceRow } from "@/lib/attendance/rows";
import { addMonths } from "@/lib/attendance/dates";

type Row = AttendanceRow & Record<string, unknown>;

function makeColumns(correctable: { min: string; max: string } | null): ColumnDef<Row>[] {
  const cols: ColumnDef<Row>[] = [
  { key: "date", header: "Огноо", sortable: true },
  { key: "statusLabel", header: "Төлөв", render: (r) => <StatusBadge variant={DAY_STATUS_VARIANTS[r.status]} label={r.statusLabel} dot /> },
  { key: "firstIn", header: "Ирсэн" },
  { key: "lastOut", header: "Явсан" },
  { key: "lateMin", header: "Хоцролт", render: (r) => formatMinutes(r.lateMin) },
  { key: "workedMin", header: "Ажилласан", render: (r) => formatMinutes(r.workedMin) },
  ];
  if (correctable) {
    cols.push({
      key: "correction", header: "",
      render: (r) => (r.date >= correctable.min && r.date <= correctable.max
        ? <Link href={`/attendance/corrections?date=${r.date}`} className="text-xs font-medium text-primary underline">Засвар хүсэх</Link>
        : null),
    });
  }
  return cols;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-foreground">{value}</p>
    </div>
  );
}

export function MyAttendanceClient({ month, rows, basePath = "/attendance", correctable = null }: {
  month: string;
  rows: AttendanceRow[];
  basePath?: string;
  /** Date range (yyyy-MM-dd) for which a correction request can still be filed; null hides the link. */
  correctable?: { min: string; max: string } | null;
}) {
  const columns = makeColumns(correctable);
  const totals = sumRows(rows);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link href={`${basePath}?month=${addMonths(month, -1)}`} aria-label="Өмнөх сар" className="rounded-md border border-border p-2 hover:bg-muted">
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <h2 className="min-w-28 text-center text-base font-semibold text-foreground" data-testid="attendance-month">{month}</h2>
        <Link href={`${basePath}?month=${addMonths(month, 1)}`} aria-label="Дараах сар" className="rounded-md border border-border p-2 hover:bg-muted">
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="attendance-totals">
        <Stat label="Ирсэн өдөр" value={totals.presentDays} />
        <Stat label="Хоцорсон өдөр" value={totals.lateDays} />
        <Stat label="Тасалсан өдөр" value={totals.absentDays} />
        <Stat label="Нийт хоцролт" value={formatMinutes(totals.lateMin)} />
        <Stat label="Нийт ажилласан" value={formatMinutes(totals.workedMin)} />
      </div>

      <DataTable<Row>
        columns={columns}
        data={rows as Row[]}
        rowKey="date"
        pageSize={31}
        emptyTitle="Ирцийн мэдээлэл олдсонгүй"
      />
    </div>
  );
}
