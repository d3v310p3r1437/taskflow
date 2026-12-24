"use client";

import Link from "next/link";
import { DataCardField, DataTable, StatusBadge, type ColumnDef } from "@/components/shared";
import type { ManagedPolicy, MyPolicy } from "@/lib/policies/core";
import { AckBadge, PolicyStatusBadge } from "./badges";

const linkClass = "font-medium text-foreground underline-offset-4 hover:text-primary hover:underline";
type Mine = MyPolicy & Record<string, unknown>;
const MineLink = ({ r }: { r: Mine }) => <Link href={`/policies/${r.id}`} className={linkClass}>{r.title}</Link>;
const MINE: ColumnDef<Mine>[] = [
  { key: "title", header: "Журам", sortable: true, render: (r) => <MineLink r={r} /> },
  { key: "code", header: "Код", sortable: true, render: (r) => r.code ?? "—" },
  { key: "category", header: "Ангилал", sortable: true, render: (r) => r.category ?? "—" },
  { key: "effectiveDate", header: "Хүчинтэй болсон", sortable: true },
  { key: "dueDate", header: "Танилцах хугацаа", sortable: true, render: (r) => r.dueDate ?? "—" },
  { key: "status", header: "Төлөв", render: (r) => <AckBadge status={r.status} /> },
];

export function MyPoliciesTable({ rows }: { rows: MyPolicy[] }) {
  return (
    <DataTable<Mine> columns={MINE} data={rows as Mine[]} rowKey="id" pageSize={15}
      searchKeys={["title", "code", "category"]} searchPlaceholder="Нэр, код, ангиллаар хайх..." emptyTitle="Танд хамаарах журам алга"
      renderMobileCard={(r) => (
        <>
          <div className="flex items-start justify-between gap-2"><MineLink r={r} /><AckBadge status={r.status} /></div>
          <div className="mt-3 border-t border-border pt-1">
            <DataCardField label="Код">{r.code ?? "—"}</DataCardField>
            <DataCardField label="Хүчинтэй болсон">{r.effectiveDate}</DataCardField>
            <DataCardField label="Танилцах хугацаа">{r.dueDate ?? "—"}</DataCardField>
          </div>
        </>
      )} />
  );
}

type Managed = ManagedPolicy & Record<string, unknown>;
const progress = (r: Managed) => (r.required === 0 ? "—" : `${r.acked}/${r.required}`);

/** For managers (opens the policy) and report readers (opens the report). */
export function ManagedPoliciesTable({ rows, manage }: { rows: ManagedPolicy[]; manage: boolean }) {
  const Title = ({ r }: { r: Managed }) => <Link href={manage ? `/policies/${r.id}` : `/policies/${r.id}/report`} className={linkClass}>{r.title}</Link>;
  const Status = ({ r }: { r: Managed }) => (
    <span className="inline-flex flex-wrap gap-1"><PolicyStatusBadge status={r.status} />{r.hasDraft && r.status === "active" && <StatusBadge variant="warning" label="Шинэ ноорогтой" />}</span>
  );
  const Progress = ({ r }: { r: Managed }) => (r.status === "draft" ? <>—</> : <Link href={`/policies/${r.id}/report`} className="underline underline-offset-4 hover:text-primary" aria-label={`${progress(r)} — ${r.title}, танилцсан тайлан`}>{progress(r)}</Link>);
  const columns: ColumnDef<Managed>[] = [
    { key: "title", header: "Журам", sortable: true, render: (r) => <Title r={r} /> },
    { key: "code", header: "Код", sortable: true, render: (r) => r.code ?? "—" },
    { key: "category", header: "Ангилал", sortable: true, render: (r) => r.category ?? "—" },
    { key: "versionNo", header: "Хувилбар", render: (r) => r.versionNo ?? "—" },
    { key: "acked", header: "Танилцсан", render: (r) => <Progress r={r} /> },
    { key: "status", header: "Төлөв", sortable: true, render: (r) => <Status r={r} /> },
  ];
  return (
    <DataTable<Managed> columns={columns} data={rows as Managed[]} rowKey="id" pageSize={15}
      searchKeys={["title", "code", "category"]} searchPlaceholder="Нэр, код, ангиллаар хайх..." emptyTitle="Журам бүртгэгдээгүй байна"
      renderMobileCard={(r) => (
        <>
          <div className="flex items-start justify-between gap-2"><Title r={r} /><Status r={r} /></div>
          <div className="mt-3 border-t border-border pt-1">
            <DataCardField label="Код">{r.code ?? "—"}</DataCardField>
            <DataCardField label="Хувилбар">{r.versionNo ?? "—"}</DataCardField>
            <DataCardField label="Танилцсан"><Progress r={r} /></DataCardField>
          </div>
        </>
      )} />
  );
}
