"use client";

import { useState, useTransition, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Power } from "lucide-react";
import { DataTable, DataCardField, ConfirmDialog, StatusBadge, UnitCombobox, type ColumnDef, type UnitOption } from "@/components/shared";
import { getUnitColor, getUserColor } from "@/lib/utils/unit-colors";
import { usePermissions } from "@/components/providers/permissions-provider";
import { toggleUserActive } from "@/server/actions/users";
import { formatDateTime } from "@/lib/utils";

type UserRow = Record<string, unknown> & {
  id: string;
  lastName: string;
  firstName: string;
  registerNo: string | null;
  isForeign: boolean | null;
  foreignDocumentNumber: string | null;
  phone: string | null;
  email: string;
  avatarUrl: string | null;
  isActive: boolean;
  lastLoginAt: Date | string | null;
  orgUnitId: string | null;
  primaryUnitName: string | null;
  assignmentCount: number;
};

/** Avatar — хүснэгт (sm) болон mobile карт (lg) хоёул ашиглана. */
function renderAvatar(row: UserRow, size: "sm" | "lg" = "sm") {
  const initials = `${row.lastName.charAt(0)}${row.firstName.charAt(0)}`.toUpperCase();
  const box = size === "lg" ? "h-11 w-11 text-sm" : "h-9 w-9 text-xs";
  if (row.avatarUrl) {
    return (
      <div className={`relative ${box} shrink-0 overflow-hidden rounded-full border border-border`}>
        <Image src={row.avatarUrl} alt={initials} fill className="object-cover" unoptimized />
      </div>
    );
  }
  const color = row.primaryUnitName ? getUnitColor(row.primaryUnitName) : getUserColor(row.id);
  return (
    <div
      className={`flex ${box} shrink-0 items-center justify-center rounded-full font-bold`}
      style={{ backgroundColor: color.bg, color: color.text, outline: `2px solid ${color.ring}`, outlineOffset: "1px" }}
    >
      {initials}
    </div>
  );
}

/** Регистр / гадаад бичиг баримтын дугаар. */
function renderRegister(row: UserRow) {
  return row.isForeign ? (
    <span className="inline-flex items-center gap-1.5">
      <StatusBadge variant="warning" label="Гадаад" />
      <span className="font-mono text-sm text-muted-foreground">{row.foreignDocumentNumber ?? "—"}</span>
    </span>
  ) : (
    <span className="font-mono text-sm text-muted-foreground">{row.registerNo ?? "—"}</span>
  );
}

/** Томилгооны багана — үндсэн нэгж / томилгооны тоо / "Томилгоогүй". */
function renderAssignment(row: UserRow) {
  if (row.primaryUnitName) {
    return <span className="text-sm text-foreground">{row.primaryUnitName}</span>;
  }
  if (row.assignmentCount > 0) {
    return <span className="text-sm text-muted-foreground">{row.assignmentCount} томилгоо</span>;
  }
  return <StatusBadge variant="neutral" label="Томилгоогүй" />;
}

export function UsersTable({ data }: { data: UserRow[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [toggleTarget, setToggleTarget] = useState<UserRow | null>(null);
  const [unitFilter, setUnitFilter] = useState<string | undefined>(undefined);

  const perms = usePermissions();
  const canUpdate = perms.includes("*") || perms.includes("users:update");
  const canToggle = perms.includes("*") || perms.includes("users:toggle");

  // Нэгжүүдийг ачаалагдсан өгөгдлөөс гарган авна (томилгоотой нэгжүүд л, тоотой).
  const unitOptions = useMemo<UnitOption[]>(() => {
    const map = new Map<string, { name: string; count: number }>();
    for (const r of data) {
      if (!r.orgUnitId || !r.primaryUnitName) continue;
      const cur = map.get(r.orgUnitId) ?? { name: r.primaryUnitName, count: 0 };
      cur.count++;
      map.set(r.orgUnitId, cur);
    }
    return [...map.entries()]
      .map(([id, v]) => ({ id, name: v.name, count: v.count }))
      .sort((a, b) => a.name.localeCompare(b.name, "mn"));
  }, [data]);

  const filtered = useMemo(
    () => (unitFilter ? data.filter((r) => r.orgUnitId === unitFilter) : data),
    [data, unitFilter]
  );

  function handleToggleConfirm() {
    if (!toggleTarget) return Promise.resolve();
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        await toggleUserActive(toggleTarget.id);
        router.refresh();
        resolve();
      });
    });
  }

  function renderActions(row: UserRow) {
    if (!canUpdate && !canToggle) return null;
    return (
      <div className="flex items-center gap-1">
        {canUpdate && (
          <Link
            href={`/users/${row.id}/edit`}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Засах"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Link>
        )}
        {canToggle && (
          <button
            onClick={() => setToggleTarget(row)}
            disabled={isPending}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            title={row.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
          >
            <Power className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

  const columns: ColumnDef<UserRow>[] = [
    {
      key: "avatarUrl",
      header: "",
      width: "48px",
      // Unit-based color: users in the same unit share the same avatar color;
      // fall back to user ID hash if no unit assignment.
      render: (row) => renderAvatar(row),
    },
    {
      key: "lastName",
      header: "Овог нэр",
      sortable: true,
      render: (row) => (
        <span className="font-medium text-foreground">
          {row.lastName} {row.firstName}
        </span>
      ),
    },
    {
      key: "registerNo",
      header: "Регистр",
      render: (row) => renderRegister(row),
    },
    {
      key: "phone",
      header: "Утас",
      render: (row) => (
        <span className="text-muted-foreground">{row.phone ?? "—"}</span>
      ),
    },
    {
      key: "email",
      header: "И-мэйл",
      sortable: true,
      render: (row) => (
        <span className="text-muted-foreground">{row.email}</span>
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
      key: "primaryUnitName",
      header: "Томилгоо",
      render: (row) => renderAssignment(row),
    },
    {
      key: "lastLoginAt",
      header: "Сүүлд нэвтэрсэн",
      render: (row) => {
        const formatted = row.lastLoginAt ? formatDateTime(row.lastLoginAt) : null;
        return formatted ? (
          <span className="text-sm tabular-nums text-muted-foreground">{formatted}</span>
        ) : (
          <span className="text-sm text-muted-foreground/60">Нэвтрээгүй</span>
        );
      },
    },
    {
      key: "id",
      header: "Үйлдэл",
      width: "90px",
      render: (row) => renderActions(row),
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        data={filtered}
        searchKeys={["lastName", "firstName"]}
        searchPlaceholder="Овог, нэрээр хайх..."
        rowKey="id"
        emptyTitle="Хэрэглэгч олдсонгүй"
        emptyDescription="Шинэ хэрэглэгч нэмнэ үү."
        toolbar={
          unitOptions.length > 0 ? (
            <UnitCombobox units={unitOptions} value={unitFilter} onChange={setUnitFilter} />
          ) : undefined
        }
        renderMobileCard={(row) => {
          const actions = renderActions(row);
          return (
            <>
              <div className="flex items-start gap-3">
                {renderAvatar(row, "lg")}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground">{row.lastName} {row.firstName}</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{row.email}</p>
                </div>
              </div>
              <div className="mt-3 border-t border-border pt-1">
                <DataCardField label="Регистр">{renderRegister(row)}</DataCardField>
                <DataCardField label="Утас">{row.phone ?? "—"}</DataCardField>
                <DataCardField label="Томилгоо">{renderAssignment(row)}</DataCardField>
                <DataCardField label="Төлөв">
                  <StatusBadge
                    variant={row.isActive ? "success" : "neutral"}
                    label={row.isActive ? "Идэвхтэй" : "Идэвхгүй"}
                    dot
                  />
                </DataCardField>
                <DataCardField label="Сүүлд нэвтэрсэн">
                  {row.lastLoginAt ? (
                    <span className="tabular-nums">{formatDateTime(row.lastLoginAt)}</span>
                  ) : (
                    <span className="text-muted-foreground/60">Нэвтрээгүй</span>
                  )}
                </DataCardField>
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
            ? `"${toggleTarget?.lastName} ${toggleTarget?.firstName}" хэрэглэгчийг идэвхгүй болгоход нэвтрэх боломжгүй болно.`
            : `"${toggleTarget?.lastName} ${toggleTarget?.firstName}" хэрэглэгчийг дахин идэвхжүүлэх гэж байна.`
        }
        onConfirm={handleToggleConfirm}
        variant={toggleTarget?.isActive ? "destructive" : "default"}
        confirmLabel={toggleTarget?.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
      />
    </>
  );
}
