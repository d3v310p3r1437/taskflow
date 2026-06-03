"use client";

import { useState, useTransition, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2, LayoutGrid, Layers, DoorOpen, Users, Briefcase, FolderOpen, Globe,
  Pencil, Power, Trash2, ChevronUp, ChevronDown,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DataTable, ConfirmDialog, StatusBadge, type ColumnDef } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { toggleUnitTypeActive, deleteUnitType, moveUnitType } from "@/server/actions/unit-types";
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

  const sortedIds = useMemo(
    () => [...data].sort((a, b) => a.orderIndex - b.orderIndex || a.name.localeCompare(b.name, "mn")).map((r) => r.id),
    [data]
  );

  function handleMove(id: string, direction: "up" | "down") {
    startTransition(async () => {
      await moveUnitType(id, direction);
      router.refresh();
    });
  }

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
      width: "140px",
      render: (row) => {
        const pos = sortedIds.indexOf(row.id);
        const isFirst = pos === 0;
        const isLast = pos === sortedIds.length - 1;
        return (
          <div className="flex items-center gap-1">
            {canUpdate && (
              <>
                <button
                  onClick={() => handleMove(row.id, "up")}
                  disabled={isPending || isFirst}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                  title="Дээш зөөх"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => handleMove(row.id, "down")}
                  disabled={isPending || isLast}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                  title="Доош зөөх"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
                <Link
                  href={`/units/types/${row.id}/edit?org=${orgId}`}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  title="Засах"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Link>
                <button
                  onClick={() => setToggleTarget(row)}
                  disabled={isPending}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                  title={row.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
                >
                  <Power className="h-3.5 w-3.5" />
                </button>
              </>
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
        );
      },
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
