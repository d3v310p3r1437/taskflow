"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Blocks, Pencil, Power } from "lucide-react";
import { DataTable, DataCardField, ConfirmDialog, StatusBadge, type ColumnDef } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { toggleOrganizationActive } from "@/server/actions/organizations";
import { formatDate } from "@/lib/utils";
import type { Organization } from "@/types";

interface OrganizationsTableProps {
  data: Organization[];
  canToggle: boolean;
}

/** Лого — хүснэгт (sm) болон mobile карт (lg) хоёул ашиглана. */
function renderLogo(row: Organization, size: "sm" | "lg" = "sm") {
  const box = size === "lg" ? "h-11 w-11 text-sm" : "h-9 w-9 text-xs";
  return row.logoUrl ? (
    <div className={`relative ${box} shrink-0 overflow-hidden rounded-xl border border-border`}>
      <Image src={row.logoUrl} alt={row.name} fill className="object-cover" unoptimized />
    </div>
  ) : (
    <div className={`flex ${box} shrink-0 items-center justify-center rounded-xl border border-border bg-muted font-bold text-muted-foreground`}>
      {row.name.charAt(0).toUpperCase()}
    </div>
  );
}

/** Брэнд өнгө — swatch + hex. */
function renderBrandColor(row: Organization) {
  return row.brandColor ? (
    <div className="flex items-center gap-2">
      <span className="h-5 w-5 rounded-full border border-border" style={{ background: row.brandColor }} />
      <span className="font-mono text-xs text-muted-foreground">{row.brandColor}</span>
    </div>
  ) : (
    <span className="text-muted-foreground">—</span>
  );
}

export function OrganizationsTable({ data, canToggle }: OrganizationsTableProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [toggleTarget, setToggleTarget] = useState<Organization | null>(null);

  const perms = usePermissions();
  const canUpdate = perms.includes("*") || perms.includes("organizations:update");
  const canModules = perms.includes("*") || perms.includes("organizations:modules");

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

  function renderActions(row: Organization) {
    if (!canUpdate && !canToggle && !canModules) return null;
    return (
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
        {canModules && (
          <Link
            href={`/organizations/${row.id}/modules`}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Модулиуд"
            aria-label="Модулиуд"
          >
            <Blocks className="h-3.5 w-3.5" />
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
    );
  }

  const columns: ColumnDef<Organization>[] = [
    {
      key: "logoUrl",
      header: "Лого",
      width: "64px",
      render: (row) => renderLogo(row),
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
      render: (row) => renderBrandColor(row),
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
      width: "130px",
      render: (row) => renderActions(row),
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
        renderMobileCard={(row) => {
          const actions = renderActions(row);
          return (
            <>
              <div className="flex items-start gap-3">
                {renderLogo(row, "lg")}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground">{row.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Регистр: {row.registerNo ?? "—"}</p>
                </div>
              </div>
              <div className="mt-3 border-t border-border pt-1">
                <DataCardField label="Өнгө">{renderBrandColor(row)}</DataCardField>
                <DataCardField label="Төлөв">
                  <StatusBadge
                    variant={row.isActive ? "success" : "neutral"}
                    label={row.isActive ? "Идэвхтэй" : "Идэвхгүй"}
                    dot
                  />
                </DataCardField>
                <DataCardField label="Үүсгэсэн огноо">{formatDate(row.createdAt)}</DataCardField>
              </div>
              {actions && (
                <div className="mt-2 flex justify-end border-t border-border pt-2">{actions}</div>
              )}
            </>
          );
        }}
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
