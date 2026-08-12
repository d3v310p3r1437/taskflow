"use client";

import { useState, useTransition, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Pencil, Power } from "lucide-react";
import { DataTable, ConfirmDialog, StatusBadge, UnitCombobox, type ColumnDef, type UnitOption } from "@/components/shared";
import { getUnitColor, getUserColor } from "@/lib/utils/unit-colors";
import { usePermissions } from "@/components/providers/permissions-provider";
import { toggleEmployeeActive } from "@/server/actions/employees";

type EmployeeRow = Record<string, unknown> & {
  id: string;
  lastName: string;
  firstName: string;
  registerNo: string | null;
  isForeign: boolean | null;
  foreignDocumentNumber: string | null;
  email: string;
  avatarUrl: string | null;
  isActive: boolean;
  profileStatus: string | null;
  gender: string | null;
  orgUnitId: string | null;
  primaryUnitName: string | null;
  positionName: string | null;
  coversFirstName: string | null;
  coversLastName: string | null;
};

type StatusFilter = "all" | "active" | "on_leave" | "archived";

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all",      label: "Бүгд" },
  { value: "active",   label: "Идэвхтэй" },
  { value: "on_leave", label: "Чөлөөтэй" },
  { value: "archived", label: "Архив" },
];

const GENDER_LABEL: Record<string, string> = { male: "Эрэгтэй", female: "Эмэгтэй" };
const MARITAL_LABEL: Record<string, string> = { single: "Гэрлээгүй", married: "Гэрлэсэн", other: "Бусад" };

export { GENDER_LABEL, MARITAL_LABEL };

export function EmployeesTable({ data }: { data: EmployeeRow[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [toggleTarget, setToggleTarget] = useState<EmployeeRow | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [unitFilter, setUnitFilter] = useState<string | undefined>(undefined);

  const perms = usePermissions();
  const canWrite = perms.includes("*") || perms.includes("hr:write");

  // Нэгжүүдийг ачаалагдсан өгөгдлөөс гарган авна (ажилтантай нэгжүүд л, тоотой).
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

  const filtered = useMemo(() => {
    return data.filter(
      (r) =>
        (statusFilter === "all" || r.profileStatus === statusFilter) &&
        (!unitFilter || r.orgUnitId === unitFilter)
    );
  }, [data, statusFilter, unitFilter]);

  function handleToggleConfirm() {
    if (!toggleTarget) return Promise.resolve();
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        await toggleEmployeeActive(toggleTarget.id);
        router.refresh();
        resolve();
      });
    });
  }

  const columns: ColumnDef<EmployeeRow>[] = [
    {
      key: "avatarUrl",
      header: "",
      width: "48px",
      render: (row) => {
        const initials = `${row.lastName.charAt(0)}${row.firstName.charAt(0)}`.toUpperCase();
        if (row.avatarUrl) {
          return (
            <div className="relative h-9 w-9 overflow-hidden rounded-full border border-border">
              <Image src={row.avatarUrl} alt={initials} fill className="object-cover" unoptimized />
            </div>
          );
        }
        const color = row.primaryUnitName
          ? getUnitColor(row.primaryUnitName)
          : getUserColor(row.id);
        return (
          <div
            className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold"
            style={{ backgroundColor: color.bg, color: color.text, outline: `2px solid ${color.ring}`, outlineOffset: "1px" }}
          >
            {initials}
          </div>
        );
      },
    },
    {
      key: "lastName",
      header: "Ажилтан",
      sortable: true,
      render: (row) => (
        <div>
          <p className="font-medium text-foreground">{row.lastName} {row.firstName}</p>
          {row.positionName && (
            <p className="text-xs text-muted-foreground mt-0.5">{row.positionName}</p>
          )}
          {row.coversFirstName && (
            <p className="mt-0.5 text-[10px] text-purple-600 dark:text-purple-400">
              ↳ {row.coversLastName} {row.coversFirstName}-ийн оронд
            </p>
          )}
        </div>
      ),
    },
    {
      key: "registerNo",
      header: "Регистр",
      render: (row) =>
        row.isForeign ? (
          <span className="inline-flex items-center gap-1.5">
            <StatusBadge variant="warning" label="Гадаад" />
            <span className="font-mono text-sm text-muted-foreground">{row.foreignDocumentNumber ?? "—"}</span>
          </span>
        ) : (
          <span className="font-mono text-sm text-muted-foreground">{row.registerNo ?? "—"}</span>
        ),
    },
    {
      key: "primaryUnitName",
      header: "Нэгж",
      render: (row) => (
        <span className="text-sm text-foreground">{row.primaryUnitName ?? "—"}</span>
      ),
    },
    {
      key: "gender",
      header: "Хүйс",
      render: (row) => (
        <span className="text-sm text-muted-foreground">
          {row.gender ? GENDER_LABEL[row.gender] ?? "—" : "—"}
        </span>
      ),
    },
    {
      key: "profileStatus",
      header: "Бүртгэлийн төлөв",
      render: (row) => {
        if (!row.profileStatus) {
          return <StatusBadge variant="neutral" label="Профайлгүй" />;
        }
        const variant =
          row.profileStatus === "active" ? "success"
          : row.profileStatus === "on_leave" ? "warning"
          : "neutral";
        const label =
          row.profileStatus === "active" ? "Идэвхтэй"
          : row.profileStatus === "on_leave" ? "Чөлөөтэй"
          : "Архив";
        return <StatusBadge variant={variant} label={label} dot />;
      },
    },
    {
      key: "isActive",
      header: "Хандалт",
      render: (row) => (
        <StatusBadge
          variant={row.isActive ? "success" : "neutral"}
          label={row.isActive ? "Нэвтрэх боломжтой" : "Хаалттай"}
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
          <Link
            href={`/hr/${row.id}`}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title="Харах"
          >
            <Eye className="h-3.5 w-3.5" />
          </Link>
          {canWrite && (
            <Link
              href={`/hr/${row.id}/edit`}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Засах"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Link>
          )}
          {canWrite && (
            <button
              onClick={() => setToggleTarget(row)}
              disabled={isPending}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
              title={row.isActive ? "Хандалт хаах" : "Хандалт нээх"}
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
      {/* Профайл төлвийн шүүлт */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_FILTERS.map((f) => {
          const count = f.value === "all" ? data.length : data.filter((r) => r.profileStatus === f.value).length;
          const active = statusFilter === f.value;
          return (
            <button
              key={f.value}
              onClick={() => setStatusFilter(f.value)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {f.label}
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-background text-foreground"}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        searchKeys={["lastName", "firstName"]}
        searchPlaceholder="Овог, нэрээр хайх..."
        rowKey="id"
        emptyTitle="Ажилтан олдсонгүй"
        emptyDescription="Шинэ ажилтан бүртгэнэ үү."
        toolbar={
          unitOptions.length > 0 ? (
            <UnitCombobox units={unitOptions} value={unitFilter} onChange={setUnitFilter} />
          ) : undefined
        }
      />

      <ConfirmDialog
        open={!!toggleTarget}
        onOpenChange={(open) => !open && setToggleTarget(null)}
        title={toggleTarget?.isActive ? "Хандалт хаах уу?" : "Хандалт нээх үү?"}
        description={
          toggleTarget?.isActive
            ? `"${toggleTarget?.lastName} ${toggleTarget?.firstName}" ажилтаны системд нэвтрэх боломжийг хаана.`
            : `"${toggleTarget?.lastName} ${toggleTarget?.firstName}" ажилтаны нэвтрэх боломжийг дахин нээнэ.`
        }
        onConfirm={handleToggleConfirm}
        variant={toggleTarget?.isActive ? "destructive" : "default"}
        confirmLabel={toggleTarget?.isActive ? "Хаах" : "Нээх"}
      />
    </>
  );
}
