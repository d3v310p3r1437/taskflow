"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Pencil, Trash2 } from "lucide-react";
import { DataTable, StatusBadge, ConfirmDialog, type ColumnDef } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { formatDate } from "@/lib/utils";
import { deletePlan } from "@/server/actions/plans";

type PlanRow = Record<string, unknown> & {
  id: string;
  title: string;
  orgUnitName: string | null;
  periodType: "yearly" | "quarterly" | "monthly";
  periodYear: number;
  periodQuarter: number | null;
  periodMonth: number | null;
  startDate: string;
  endDate: string;
  status: "draft" | "active" | "closed";
  usesWeighting: boolean;
  createdByName: string | null;
};

function periodLabel(row: PlanRow): string {
  if (row.periodType === "yearly")    return `${row.periodYear} он`;
  if (row.periodType === "quarterly") return `${row.periodYear} / Q${row.periodQuarter ?? "?"}`;
  if (row.periodType === "monthly")   return `${row.periodYear} / ${row.periodMonth ?? "?"}-р сар`;
  return String(row.periodYear);
}

function planStatusBadge(status: PlanRow["status"]) {
  switch (status) {
    case "draft":  return <StatusBadge variant="neutral" label="Ноорог" dot />;
    case "active": return <StatusBadge variant="success" label="Идэвхтэй" dot />;
    case "closed": return <StatusBadge variant="info"    label="Хаагдсан" dot />;
  }
}

export function PlansTable({ data }: { data: PlanRow[] }) {
  const router = useRouter();
  const perms = usePermissions();
  const canUpdate = perms.includes("*") || perms.includes("plans:update");
  const canDelete = perms.includes("*") || perms.includes("plans:delete");

  const [deleteTarget, setDeleteTarget] = useState<PlanRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleDeleteConfirm() {
    if (!deleteTarget) return Promise.resolve();
    setDeleteError(null);
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deletePlan(deleteTarget.id);
        if (!result.ok) {
          setDeleteError(result.error);
          resolve();
          return;
        }
        setDeleteTarget(null);
        router.refresh();
        resolve();
      });
    });
  }

  const columns: ColumnDef<PlanRow>[] = [
    {
      key: "title",
      header: "Гарчиг",
      sortable: true,
      render: (row) => (
        <Link
          href={`/plans/${row.id}`}
          className="font-medium text-foreground hover:text-primary hover:underline underline-offset-2 transition-colors"
        >
          {row.title}
        </Link>
      ),
    },
    {
      key: "orgUnitName",
      header: "Нэгж",
      render: (row) => (
        <span className="text-muted-foreground">{row.orgUnitName ?? "Байгууллагын хэмжээ"}</span>
      ),
    },
    {
      key: "periodType",
      header: "Хугацаа",
      sortable: true,
      render: (row) => (
        <span className="text-muted-foreground">{periodLabel(row)}</span>
      ),
    },
    {
      key: "startDate",
      header: "Эхлэх",
      render: (row) => (
        <span className="text-muted-foreground">
          {formatDate(row.startDate)}
        </span>
      ),
    },
    {
      key: "endDate",
      header: "Дуусах",
      render: (row) => (
        <span className="text-muted-foreground">
          {formatDate(row.endDate)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Статус",
      render: (row) => planStatusBadge(row.status),
    },
    {
      key: "usesWeighting",
      header: "Жин",
      render: (row) => (
        <span className={row.usesWeighting ? "text-primary text-xs font-medium" : "text-muted-foreground text-xs"}>
          {row.usesWeighting ? "Тийм" : "Үгүй"}
        </span>
      ),
    },
    {
      key: "id",
      header: "Үйлдэл",
      width: "80px",
      render: (row) => (
        <div className="flex items-center gap-1">
          <Link
            href={`/plans/${row.id}`}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Дэлгэрэнгүй харах"
          >
            <Eye className="h-3.5 w-3.5" />
          </Link>
          {canUpdate && (
            <Link
              href={`/plans/${row.id}/edit`}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Засах"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Link>
          )}
          {canDelete && (
            <button
              onClick={() => { setDeleteError(null); setDeleteTarget(row); }}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              title="Устгах"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        data={data}
        searchKey="title"
        searchPlaceholder="Гарчгаар хайх..."
        rowKey="id"
        emptyTitle="Төлөвлөгөө олдсонгүй"
        emptyDescription="Шинэ төлөвлөгөө нэмнэ үү."
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) { setDeleteTarget(null); setDeleteError(null); } }}
        title={`"${deleteTarget?.title ?? ""}" төлөвлөгөөг устгах уу?`}
        description={deleteError ?? "Устгасан төлөвлөгөөг сэргээх боломжгүй."}
        onConfirm={handleDeleteConfirm}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </>
  );
}
