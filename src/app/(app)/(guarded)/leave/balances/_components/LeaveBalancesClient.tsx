"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Search, BarChart2 } from "lucide-react";
import { EmptyState, DataCardField } from "@/components/shared";
import { GrantLeaveDialog } from "./GrantLeaveDialog";
import { PermissionGate } from "@/components/providers/permissions-provider";
import type { LeaveBalanceRow, CalendarUnitOption } from "@/server/actions/annual-leave";

interface Props {
  rows:          LeaveBalanceRow[];
  units:         CalendarUnitOption[];
  orgHolidays?:  string[];
}

export function LeaveBalancesClient({ rows, units, orgHolidays }: Props) {
  const router = useRouter();
  const [search,  setSearch]  = useState("");
  const [unitId,  setUnitId]  = useState<string>("");

  function refresh() { router.refresh(); }

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return rows.filter(r => {
      if (unitId && r.unitId !== unitId) return false;
      if (q) {
        const name = `${r.lastName} ${r.firstName}`.toLowerCase();
        if (!name.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, unitId]);

  // Summary stats
  const totalEntitlement = filtered.reduce((s, r) => s + r.entitlementDays, 0);
  const totalUsed        = filtered.reduce((s, r) => s + r.usedDays, 0);
  const avgUsed          = filtered.length > 0 ? (totalUsed / filtered.length).toFixed(1) : "0";
  const highRemaining    = filtered.filter(r => r.remainingDays > 10 && r.entitlementDays > 0);

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={BarChart2}
        title="Ажилтан байхгүй"
        description="Идэвхтэй ажилтаны мэдээлэл олдсонгүй."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Ажилтан</p>
          <p className="text-2xl font-bold text-foreground mt-1">{filtered.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Нийт нийт эрх</p>
          <p className="text-2xl font-bold text-foreground mt-1">{totalEntitlement}<span className="text-sm font-normal text-muted-foreground ml-1">өдөр</span></p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Дундаж ашигласан</p>
          <p className="text-2xl font-bold text-foreground mt-1">{avgUsed}<span className="text-sm font-normal text-muted-foreground ml-1">өдөр</span></p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Өндөр үлдэгдэлтэй (&gt;10 өдөр)</p>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{highRemaining.length}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            placeholder="Нэрээр хайх..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        {units.length > 0 && (
          <select
            value={unitId}
            onChange={(e) => setUnitId(e.target.value)}
            className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Бүх нэгж</option>
            {units.map(u => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        )}
        <span className="ml-auto self-center text-xs text-muted-foreground">
          {filtered.length} ажилтан
        </span>
      </div>

      {/* Mobile: карт хэлбэр (<md) */}
      <div className="flex flex-col gap-3 md:hidden">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-4 text-center text-sm text-muted-foreground">
            Тохирох ажилтан олдсонгүй.
          </div>
        ) : filtered.map((row) => {
          const name      = `${row.lastName.charAt(0)}.${row.firstName}`;
          const usedPct   = row.entitlementDays > 0
            ? Math.round(((row.usedDays + row.pendingDays) / row.entitlementDays) * 100)
            : 0;
          const isHighRem = row.remainingDays > 10 && row.entitlementDays > 0;
          const isLow     = row.remainingDays <= 3 && row.entitlementDays > 0;

          return (
            <div
              key={row.profileId}
              className="rounded-xl border border-border bg-card p-4"
              style={{ boxShadow: "var(--shadow-sm)" }}
            >
              <p className="font-semibold text-foreground">{name}</p>
              <div className="mt-3 border-t border-border pt-1">
                <DataCardField label="Нэгж">{row.unitName ?? "—"}</DataCardField>
                <DataCardField label="Албан тушаал">{row.positionName ?? "—"}</DataCardField>
                <DataCardField label="Ажл. жил">{row.serviceYears} жил</DataCardField>
                <DataCardField label="Нийт эрх">
                  <span className="font-semibold text-foreground">{row.entitlementDays}</span>
                </DataCardField>
                <DataCardField label="Ашигласан">
                  <span className="font-medium text-foreground">{row.usedDays}</span>
                  {usedPct > 0 && (
                    <span className="ml-1 text-[10px] text-muted-foreground">({usedPct}%)</span>
                  )}
                </DataCardField>
                <DataCardField label="Хүлээгдэж буй">
                  {row.pendingDays > 0 ? (
                    <span className="font-medium text-amber-600 dark:text-amber-400">{row.pendingDays}</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </DataCardField>
                <DataCardField label="Үлдэгдэл">
                  <span className={`font-semibold ${isLow ? "text-destructive" : isHighRem ? "text-amber-600 dark:text-amber-400" : "text-green-600 dark:text-green-400"}`}>
                    {row.remainingDays}
                  </span>
                </DataCardField>
              </div>
              <div className="mt-2 flex justify-end border-t border-border pt-2">
                <PermissionGate permission="hr:write"><GrantLeaveDialog employee={row} onSuccess={refresh} orgHolidays={orgHolidays} /></PermissionGate>
              </div>
            </div>
          );
        })}
      </div>

      {/* Table */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Ажилтан</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Нэгж</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Албан тушаал</th>
              <th className="px-4 py-3 text-center font-medium text-muted-foreground">Ажл. жил</th>
              <th className="px-4 py-3 text-center font-medium text-muted-foreground">Нийт эрх</th>
              <th className="px-4 py-3 text-center font-medium text-muted-foreground">Ашигласан</th>
              <th className="px-4 py-3 text-center font-medium text-muted-foreground">Хүлээгдэж буй</th>
              <th className="px-4 py-3 text-center font-medium text-muted-foreground">Үлдэгдэл</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  Тохирох ажилтан олдсонгүй.
                </td>
              </tr>
            ) : filtered.map((row) => {
              const name         = `${row.lastName.charAt(0)}.${row.firstName}`;
              const usedPct      = row.entitlementDays > 0
                ? Math.round(((row.usedDays + row.pendingDays) / row.entitlementDays) * 100)
                : 0;
              const isHighRem    = row.remainingDays > 10 && row.entitlementDays > 0;
              const isLow        = row.remainingDays <= 3 && row.entitlementDays > 0;

              return (
                <tr key={row.profileId} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 font-medium text-foreground whitespace-nowrap">{name}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs max-w-[140px] truncate">
                    {row.unitName ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground text-xs max-w-[140px] truncate">
                    {row.positionName ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-center text-muted-foreground">{row.serviceYears} жил</td>
                  <td className="px-4 py-3 text-center font-semibold text-foreground">{row.entitlementDays}</td>
                  <td className="px-4 py-3 text-center">
                    <span className="text-foreground font-medium">{row.usedDays}</span>
                    {usedPct > 0 && (
                      <span className="ml-1 text-[10px] text-muted-foreground">({usedPct}%)</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {row.pendingDays > 0 ? (
                      <span className="text-amber-600 dark:text-amber-400 font-medium">{row.pendingDays}</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={`font-semibold ${isLow ? "text-destructive" : isHighRem ? "text-amber-600 dark:text-amber-400" : "text-green-600 dark:text-green-400"}`}>
                      {row.remainingDays}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <PermissionGate permission="hr:write"><GrantLeaveDialog employee={row} onSuccess={refresh} orgHolidays={orgHolidays} /></PermissionGate>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
