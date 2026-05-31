"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2, LayoutGrid, Layers, DoorOpen, Users, Briefcase, FolderOpen, Globe,
  Pencil, Power, Trash2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DataTable, ConfirmDialog, StatusBadge, type ColumnDef } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { toggleUnitTypeActive, deleteUnitType } from "@/server/actions/unit-types";
import type { UnitType } from "@/types";

const ICON_MAP: Record<string, LucideIcon> = {
  Building2, LayoutGrid, Layers, DoorOpen, Users, Briefcase, FolderOpen, Globe,
};

interface UnitTypeTableProps {
  data: UnitType[];
  orgId: string;
}

export function UnitTypeTable({ data, orgId }: UnitTypeTableProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [toggleTarget, setToggleTarget] = useState<UnitType | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UnitType | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const perms = usePermissions();
  const canUpdate = perms.includes("*") || perms.includes("unit-types:update");
  const canDelete = perms.includes("*") || perms.includes("unit-types:delete");

  function handleToggleConfirm() {
    if (!toggleTarget) return Promise.resolve();
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        await toggleUnitTypeActive(toggleTarget.id);
        router.refresh();
        resolve();
      });
    });
  }

  function handleDeleteConfirm() {
    if (!deleteTarget) return Promise.resolve();
    setDeleteError(null);
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deleteUnitType(deleteTarget.id);
        if (!result.ok) {
          setDeleteError(result.error);
        } else {
          setDeleteTarget(null);
          router.refresh();
        }
        resolve();
      });
    });
  }

  const columns: ColumnDef<UnitType>[] = [
    {
      key: "icon",
      header: "Дүрс",
      width: "56px",
      render: (row) => {
        const Icon: LucideIcon = row.icon ? (ICON_MAP[row.icon] ?? Building2) : Building2;
        return <Icon className="h-4 w-4 text-muted-foreground" />;
      },
    },
    {
      key: "name",
      header: "Нэр",
      sortable: true,
      render: (row) => <span className="font-medium text-foreground">{row.name}</span>,
    },
    {
      key: "orderIndex",
      header: "Эрэмбэ",
      sortable: true,
      width: "80px",
      render: (row) => <span className="text-muted-foreground">{row.orderIndex}</span>,
    },
    {
      key: "isActive",
      header: "Төлөв",
      width: "120px",
      render: (row) => (
        <StatusBadge
          variant={row.isActive ? "success" : "neutral"}
          label={row.isActive ? "Идэвхтэй" : "Идэвхгүй"}
          dot
        />
      ),
    },
    {
      key: "id",
      header: "Үйлдэл",
      width: "100px",
      render: (row) => (
        <div className="flex items-center gap-1">
          {canUpdate && (
            <Link
              href={`/units/types/${row.id}/edit?org=${orgId}`}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Засах"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Link>
          )}
          {canUpdate && (
            <button
              onClick={() => setToggleTarget(row)}
              disabled={isPending}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
              title={row.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
            >
              <Power className="h-3.5 w-3.5" />
            </button>
          )}
          {canDelete && (
            <button
              onClick={() => { setDeleteError(null); setDeleteTarget(row); }}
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
        emptyTitle="Нэгжийн төрөл олдсонгүй"
        emptyDescription="Шинэ нэгжийн төрөл нэмнэ үү."
      />

      <ConfirmDialog
        open={!!toggleTarget}
        onOpenChange={(open) => !open && setToggleTarget(null)}
        title={toggleTarget?.isActive ? "Идэвхгүй болгох уу?" : "Идэвхжүүлэх үү?"}
        description={
          toggleTarget?.isActive
            ? `"${toggleTarget?.name}" төрлийг идэвхгүй болгоход шинэ нэгж үүсгэхэд сонголт болгохгүй.`
            : `"${toggleTarget?.name}" төрлийг дахин идэвхжүүлэх гэж байна.`
        }
        onConfirm={handleToggleConfirm}
        variant={toggleTarget?.isActive ? "destructive" : "default"}
        confirmLabel={toggleTarget?.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) { setDeleteTarget(null); setDeleteError(null); } }}
        title="Нэгжийн төрөл устгах уу?"
        description={
          deleteError
            ? deleteError
            : `"${deleteTarget?.name}" төрлийг бүрмөсөн устгах гэж байна. Энэ төрлийг ашиглаж буй нэгж байвал устгах боломжгүй.`
        }
        onConfirm={handleDeleteConfirm}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </>
  );
}
