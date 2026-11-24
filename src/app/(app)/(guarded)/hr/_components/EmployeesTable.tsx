"use client";

import { useState, useTransition, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Pencil, Power } from "lucide-react";
import { DataTable, DataCardField, ConfirmDialog, StatusBadge, UnitCombobox, type ColumnDef, type UnitOption } from "@/components/shared";
import { getUnitColor, getUserColor } from "@/lib/utils/unit-colors";
import { usePermissions } from "@/components/providers/permissions-provider";
import { toggleEmployeeActive } from "@/server/actions/employees";
import { coverLabel, substituteLabel } from "@/lib/hr/appointment-subtype";
import { activeLeaveLabel } from "@/lib/hr/active-leave";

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
  coversName: string | null;
  coversSubtype: string | null;
  substituteName: string | null;
  substituteSubtype: string | null;
  activeLeaveType: string | null;
  activeLeaveEnd: string | null;
};

/** HR-007 / Q-38: "↳ X-ийн оронд" (by subtype) and, for an absent person, "Орлогч: Y (…)". */
function CoverLines({ row }: { row: EmployeeRow }) {
  const cover = coverLabel(row.coversSubtype, row.coversName);
  const sub = row.profileStatus === "on_leave" ? substituteLabel(row.substituteSubtype, row.substituteName) : null;
  const leave = activeLeaveLabel(row.activeLeaveType, row.activeLeaveEnd);
  return (
    <>
      {leave && <p className="mt-0.5 whitespace-nowrap text-[10px] text-warning-emphasis" title={leave.full}>{leave.short}</p>}
      {cover && <p className="mt-0.5 text-[10px] text-chart-3">↳ {cover}</p>}
      {sub && <p className="mt-0.5 text-[10px] text-warning-emphasis">{sub}</p>}
    </>
  );
}

type StatusFilter = "all" | "active" | "on_leave" | "archive" | "no_profile" | "no_unit";

/** PC-20 (A) / U-05: «Профайлгүй» and «Нэгж сонгоогүй» chips appear only when such people exist. */
const STATUS_FILTERS: { value: StatusFilter; label: string; match: (r: EmployeeRow) => boolean; hideWhenEmpty?: boolean }[] = [
  { value: "all",        label: "Бүгд",           match: () => true },
  { value: "active",     label: "Идэвхтэй",       match: (r) => r.profileStatus === "active" },
  { value: "on_leave",   label: "Чөлөөтэй",       match: (r) => r.profileStatus === "on_leave" },
  { value: "archive",    label: "Архив",          match: (r) => r.profileStatus === "archive" },
  { value: "no_profile", label: "Профайлгүй",     match: (r) => !r.profileStatus, hideWhenEmpty: true },
  { value: "no_unit",    label: "Нэгж сонгоогүй", match: (r) => !!r.profileStatus && r.profileStatus !== "archive" && !r.orgUnitId, hideWhenEmpty: true },
];

const GENDER_LABEL: Record<string, string> = { male: "Эрэгтэй", female: "Эмэгтэй" };
const MARITAL_LABEL: Record<string, string> = { single: "Гэрлээгүй", married: "Гэрлэсэн", other: "Бусад" };

export { GENDER_LABEL, MARITAL_LABEL };

/** Avatar — хүснэгт (sm) болон mobile карт (lg) хоёул ашиглана. */
function renderAvatar(row: EmployeeRow, size: "sm" | "lg" = "sm") {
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

/** Бүртгэлийн төлвийн badge — хүснэгт болон карт хоёул ашиглана. */
function renderProfileStatus(row: EmployeeRow) {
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
}

/** Регистр / гадаад бичиг баримтын дугаар. */
function renderRegister(row: EmployeeRow) {
  return row.isForeign ? (
    <span className="inline-flex items-center gap-1.5">
      <StatusBadge variant="warning" label="Гадаад" />
      <span className="font-mono text-sm text-muted-foreground">{row.foreignDocumentNumber ?? "—"}</span>
    </span>
  ) : (
    <span className="font-mono text-sm text-muted-foreground">{row.registerNo ?? "—"}</span>
  );
}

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
        STATUS_FILTERS.find((f) => f.value === statusFilter)!.match(r) &&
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

  function renderActions(row: EmployeeRow) {
    return (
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
    );
  }

  const columns: ColumnDef<EmployeeRow>[] = [
    {
      key: "avatarUrl",
      header: "",
      width: "48px",
      render: (row) => renderAvatar(row),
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
          <CoverLines row={row} />
        </div>
      ),
    },
    {
      key: "registerNo",
      header: "Регистр",
      render: (row) => renderRegister(row),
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
      render: (row) => renderProfileStatus(row),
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
      render: (row) => renderActions(row),
    },
  ];

  return (
    <>
      {/* Профайл төлвийн шүүлт */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_FILTERS.map((f) => {
          const count = data.filter(f.match).length;
          if (f.hideWhenEmpty && count === 0 && statusFilter !== f.value) return null;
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
        renderMobileCard={(row) => (
          <>
            <div className="flex items-start gap-3">
              {renderAvatar(row, "lg")}
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">{row.lastName} {row.firstName}</p>
                {row.positionName && (
                  <p className="mt-0.5 text-xs text-muted-foreground">{row.positionName}</p>
                )}
                <CoverLines row={row} />
              </div>
            </div>
            <div className="mt-3 border-t border-border pt-1">
              <DataCardField label="Регистр">{renderRegister(row)}</DataCardField>
              <DataCardField label="Нэгж">{row.primaryUnitName ?? "—"}</DataCardField>
              <DataCardField label="Хүйс">
                {row.gender ? GENDER_LABEL[row.gender] ?? "—" : "—"}
              </DataCardField>
              <DataCardField label="Бүртгэлийн төлөв">{renderProfileStatus(row)}</DataCardField>
              <DataCardField label="Хандалт">
                <StatusBadge
                  variant={row.isActive ? "success" : "neutral"}
                  label={row.isActive ? "Нэвтрэх боломжтой" : "Хаалттай"}
                  dot
                />
              </DataCardField>
            </div>
            <div className="mt-2 flex justify-end border-t border-border pt-2">
              {renderActions(row)}
            </div>
          </>
        )}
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
