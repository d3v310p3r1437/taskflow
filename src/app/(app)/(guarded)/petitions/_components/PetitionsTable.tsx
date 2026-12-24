"use client";

import Link from "next/link";
import { DataCardField, DataTable, type ColumnDef } from "@/components/shared";
import { PETITION_KIND_LABELS } from "@/db/schema/petitions";
import type { PetitionListRow } from "@/lib/petitions/core";
import { PetitionBadges } from "./badges";

type Row = PetitionListRow & { kindLabel: string; target: string } & Record<string, unknown>;
const Title = ({ row }: { row: Row }) => (
  <Link href={`/petitions/${row.id}`} className="font-medium text-foreground underline-offset-4 hover:text-primary hover:underline">
    <span className="whitespace-nowrap">{row.number}</span> · {row.subject}
  </Link>
);

const COLUMNS: ColumnDef<Row>[] = [
  { key: "number", header: "Өргөдөл", sortable: true, render: (r) => <Title row={r} /> },
  { key: "kindLabel", header: "Төрөл", sortable: true },
  { key: "target", header: "Хариуцагч", sortable: true },
  { key: "receivedAt", header: "Ирсэн", sortable: true, render: (r) => <span className="whitespace-nowrap">{r.receivedAt}</span> },
  { key: "dueDate", header: "Хугацаа", sortable: true, render: (r) => <span className="whitespace-nowrap">{r.dueDate}</span> },
  { key: "status", header: "Төлөв", sortable: true, render: (r) => <PetitionBadges status={r.status} signal={r.signal} /> },
];

export function PetitionsTable({ rows, emptyTitle }: { rows: PetitionListRow[]; emptyTitle: string }) {
  const data = rows.map((r) => ({ ...r, kindLabel: PETITION_KIND_LABELS[r.kind], target: [r.unit, r.assignee].filter(Boolean).join(" · ") || "—" })) as Row[];
  return (
    <DataTable<Row> columns={COLUMNS} data={data} rowKey="id" pageSize={20}
      searchKeys={["number", "subject", "target", "topic", "kindLabel"]} searchPlaceholder="Дугаар, гарчиг, хариуцагчаар хайх..." emptyTitle={emptyTitle}
      renderMobileCard={(r) => (
        <>
          <div className="space-y-2"><Title row={r} /><div><PetitionBadges status={r.status} signal={r.signal} /></div></div>
          <div className="mt-3 border-t border-border pt-1">
            <DataCardField label="Төрөл">{r.kindLabel}</DataCardField>
            <DataCardField label="Хариуцагч">{r.target}</DataCardField>
            <DataCardField label="Ирсэн">{r.receivedAt}</DataCardField>
            <DataCardField label="Хугацаа">{r.dueDate}</DataCardField>
          </div>
        </>
      )} />
  );
}
