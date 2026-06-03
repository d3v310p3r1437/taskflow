"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { DataTable, ConfirmDialog, type ColumnDef } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { formatDate } from "@/lib/utils";
import { deletePosition } from "@/server/actions/positions";

type PositionRow = Record<string, unknown> & {
  id: string;
  name: string;
  description: string | null;
  unitName: string | null;
  createdAt: Date;
};

export function PositionsTable({ data }: { data: PositionRow[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [deleteTarget, setDeleteTarget] = useState<PositionRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const perms = usePermissions();
  const canUpdate = perms.includes("*") || perms.includes("positions:update");
  const canDelete = perms.includes("*") || perms.includes("positions:delete");

  function handleDeleteConfirm() {
    if (!deleteTarget) return Promise.resolve();
    setDeleteError(null);
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deletePosition(deleteTarget.id);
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

  const columns: ColumnDef<PositionRow>[] = [
    {
      key: "name",
      header: "Нэр",
      sortable: true,
      render: (row) => <span className="font-medium text-foreground">{row.name}</span>,
    },
    {
      key: "unitName",
      header: "Нэгж",
      render: (row) => (
        <span className="text-muted-foreground">{row.unitName ?? "Нийтлэг"}</span>
      ),
    },
    {
      key: "description",
      header: "Тайлбар",
      render: (row) => (
        <span className="max-w-xs truncate text-muted-foreground">
          {row.description ?? "—"}
        </span>
      ),
    },
    {
      key: "createdAt",
      header: "Үүсгэсэн огноо",
      sortable: true,
      render: (row) => (
        <span className="text-muted-foreground">
          {formatDate(row.createdAt)}
        </span>
      ),
    },
    {
      key: "id",
      header: "Үйлдэл",
      width: "90px",
      render: (row) => (
        <div className="flex items-center gap-1">
          {canUpdate && (
            <Link
              href={`/positions/${row.id}/edit`}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Засах"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Link>
          )}
          {canDelete && (
            <button
              onClick={() => { setDeleteTarget(row); setDeleteError(null); }}
              disabled={isPending}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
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
        searchKey="name"
        searchPlaceholder="Нэрээр хайх..."
        rowKey="id"
        emptyTitle="Албан тушаал олдсонгүй"
        emptyDescription="Шинэ албан тушаал нэмнэ үү."
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) { setDeleteTarget(null); setDeleteError(null); } }}
        title="Устгах уу?"
        description={
          deleteError
            ? deleteError
            : `"${deleteTarget?.name}" албан тушаалыг устгах гэж байна. Энэ үйлдлийг буцаах боломжгүй.`
        }
        onConfirm={handleDeleteConfirm}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </>
  );
}
