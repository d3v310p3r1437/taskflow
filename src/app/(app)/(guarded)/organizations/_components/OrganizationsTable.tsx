"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Power } from "lucide-react";
import { DataTable, ConfirmDialog, StatusBadge, type ColumnDef } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { toggleOrganizationActive } from "@/server/actions/organizations";
import { formatDate } from "@/lib/utils";
import type { Organization } from "@/types";

interface OrganizationsTableProps {
  data: Organization[];
  canToggle: boolean;
}

export function OrganizationsTable({ data, canToggle }: OrganizationsTableProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [toggleTarget, setToggleTarget] = useState<Organization | null>(null);

  const perms = usePermissions();
  const canUpdate = perms.includes("*") || perms.includes("organizations:update");

  function handleToggleConfirm() {
    if (!toggleTarget) return Promise.resolve();
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        await toggleOrganizationActive(toggleTarget.id);
        router.refresh();
        resolve();
      });
    });
  }

  const columns: ColumnDef<Organization>[] = [
    {
      key: "logoUrl",
      header: "Лого",
      width: "64px",
      render: (row) =>
        row.logoUrl ? (
          <div className="relative h-9 w-9 overflow-hidden rounded-xl border border-border">
            <Image src={row.logoUrl} alt={row.name} fill className="object-cover" unoptimized />
          </div>
        ) : (
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-muted text-xs font-bold text-muted-foreground">
            {row.name.charAt(0).toUpperCase()}
          </div>
        ),
    },
    {
      key: "name",
      header: "Байгууллагын нэр",
      sortable: true,
      render: (row) => (
        <span className="font-medium text-foreground">{row.name}</span>
      ),
    },
    {
      key: "registerNo",
      header: "Регистр",
      render: (row) => (
        <span className="text-muted-foreground">{row.registerNo ?? "—"}</span>
      ),
    },
    {
      key: "brandColor",
      header: "Өнгө",
      render: (row) =>
        row.brandColor ? (
          <div className="flex items-center gap-2">
            <span
              className="h-5 w-5 rounded-full border border-border"
              style={{ background: row.brandColor }}
            />
            <span className="font-mono text-xs text-muted-foreground">{row.brandColor}</span>
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "isActive",
      header: "Төлөв",
      render: (row) => (
        <StatusBadge
          variant={row.isActive ? "success" : "neutral"}
          label={row.isActive ? "Идэвхтэй" : "Идэвхгүй"}
          dot
        />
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
      width: "100px",
      render: (row) => (
        <div className="flex items-center gap-1">
          {canUpdate && (
            <Link
              href={`/organizations/${row.id}/edit`}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Засах"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Link>
          )}
          {canToggle && (
            <button
              onClick={() => setToggleTarget(row)}
              disabled={isPending}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
              title={row.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
            >
              <Power className="h-3.5 w-3.5" />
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
        searchPlaceholder="Байгууллагын нэрээр хайх..."
        rowKey="id"
        emptyTitle="Байгууллага олдсонгүй"
        emptyDescription="Дээрх хайлтаа өөрчилж үзнэ үү."
      />

      <ConfirmDialog
        open={!!toggleTarget}
        onOpenChange={(open) => !open && setToggleTarget(null)}
        title={toggleTarget?.isActive ? "Идэвхгүй болгох уу?" : "Идэвхжүүлэх үү?"}
        description={
          toggleTarget?.isActive
            ? `"${toggleTarget?.name}" байгууллагыг идэвхгүй болгоход тухайн байгууллагын хэрэглэгчид нэвтрэх боломжгүй болно.`
            : `"${toggleTarget?.name}" байгууллагыг дахин идэвхжүүлэх гэж байна.`
        }
        onConfirm={handleToggleConfirm}
        variant={toggleTarget?.isActive ? "destructive" : "default"}
        confirmLabel={toggleTarget?.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
      />
    </>
  );
}
