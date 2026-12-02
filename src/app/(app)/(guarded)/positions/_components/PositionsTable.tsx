"use client";

import { useState, useTransition, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronUp, ChevronDown, Pencil, Trash2, Search, Building2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared";
import { EmptyState, DataCardField } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { formatDate } from "@/lib/utils";
import { deletePosition, movePosition } from "@/server/actions/positions";
import { POSITION_TYPE_LABELS, type PositionType } from "@/db/schema/employee-employment";

type PositionRow = Record<string, unknown> & {
  id: string;
  name: string;
  description: string | null;
  orgUnitId: string | null;
  sortOrder: number;
  unitName: string | null;
  positionType: string | null;
  headcount: number;
  createdAt: Date;
};

// U-09
const typeLabel = (t: string | null) => (t && t in POSITION_TYPE_LABELS ? POSITION_TYPE_LABELS[t as PositionType] : "—");

export function PositionsTable({ data }: { data: PositionRow[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [deleteTarget, setDeleteTarget] = useState<PositionRow | null>(null);
  const [search, setSearch] = useState("");

  const perms = usePermissions();
  const canUpdate = perms.includes("*") || perms.includes("positions:update");
  const canDelete = perms.includes("*") || perms.includes("positions:delete");

  const filtered = useMemo(() => {
    if (!search.trim()) return data;
    const q = search.toLowerCase();
    return data.filter((r) => r.name.toLowerCase().includes(q));
  }, [data, search]);

  // Group by orgUnitId — data arrives pre-sorted by (unitName NULLS FIRST, sortOrder, name)
  const groups = useMemo(() => {
    const map = new Map<string | null, PositionRow[]>();
    for (const row of filtered) {
      const key = row.orgUnitId;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(row);
    }
    return [...map.entries()];
  }, [filtered]);

  function handleMove(row: PositionRow, direction: "up" | "down") {
    startTransition(async () => {
      const result = await movePosition(row.id, direction);
      if (!result.ok) toast.error(result.error);
      else router.refresh();
    });
  }

  // Мөрийн үйлдэл — хүснэгт ба картад ижил.
  function renderRowActions(row: PositionRow, isFirst: boolean, isLast: boolean) {
    if (!canUpdate && !canDelete) return null;
    return (
      <>
        {canUpdate && (
          <>
            <button
              onClick={() => handleMove(row, "up")}
              disabled={isPending || isFirst}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
              title="Дээш зөөх"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => handleMove(row, "down")}
              disabled={isPending || isLast}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
              title="Доош зөөх"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            <Link
              href={`/positions/${row.id}/edit`}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Засах"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Link>
          </>
        )}
        {canDelete && (
          <button
            onClick={() => setDeleteTarget(row)}
            disabled={isPending}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
            title="Устгах"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </>
    );
  }

  function handleDeleteConfirm() {
    if (!deleteTarget) return Promise.resolve();
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deletePosition(deleteTarget.id);
        if (!result.ok) {
          toast.error(result.error);
          setDeleteTarget(null);
          resolve();
          return;
        }
        setDeleteTarget(null);
        router.refresh();
        resolve();
      });
    });
  }

  return (
    <>
      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Нэрээр хайх..."
          className="w-full rounded-lg border bg-background py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>

      {/* Empty state */}
      {groups.length === 0 && (
        <EmptyState
          title="Албан тушаал олдсонгүй"
          description={search ? "Хайлтын үр дүн байхгүй." : "Шинэ албан тушаал нэмнэ үү."}
        />
      )}

      {/* Grouped sections */}
      <div className="space-y-4">
        {groups.map(([unitId, rows]) => {
          const unitName = rows[0].unitName ?? "Нийтлэг";
          return (
            <div key={unitId ?? "__null__"} className="rounded-lg border overflow-hidden">
              {/* Group header */}
              <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5">
                <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="text-sm font-medium">{unitName}</span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {rows.length} албан тушаал · {rows.reduce((n, r) => n + r.headcount, 0)} хүн
                </span>
              </div>

              {/* Mobile: карт (<md) */}
              <div className="md:hidden divide-y divide-border">
                {rows.map((row, i) => {
                  const actions = renderRowActions(row, i === 0, i === rows.length - 1);
                  return (
                    <div key={row.id} className="p-4">
                      <p className="text-sm font-semibold text-foreground">{row.name}</p>
                      <div className="mt-2 border-t border-border pt-1">
                        <DataCardField label="Төрөл">{typeLabel(row.positionType)}</DataCardField>
                        <DataCardField label="Хүний тоо">{row.headcount}</DataCardField>
                        <DataCardField label="Тайлбар">{row.description ?? "—"}</DataCardField>
                        <DataCardField label="Үүсгэсэн огноо">{formatDate(row.createdAt)}</DataCardField>
                      </div>
                      {actions && (
                        <div className="mt-2 flex items-center justify-end gap-1 border-t border-border pt-2">
                          {actions}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Rows (md-с дээш) */}
              <table className="hidden md:table w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/20">
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Нэр</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Төрөл</th>
                    <th className="px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">Хүний тоо</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Тайлбар</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Үүсгэсэн огноо</th>
                    {(canUpdate || canDelete) && (
                      <th className="w-[130px] px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Үйлдэл</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => {
                    const isFirst = i === 0;
                    const isLast = i === rows.length - 1;
                    return (
                      <tr
                        key={row.id}
                        className="border-b last:border-0 transition-colors hover:bg-muted/30"
                      >
                        <td className="px-4 py-3 font-medium text-foreground">{row.name}</td>
                        <td className="px-4 py-3 text-muted-foreground">{typeLabel(row.positionType)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-foreground">{row.headcount}</td>
                        <td className="px-4 py-3 max-w-xs">
                          <span className="truncate block text-muted-foreground">
                            {row.description ?? "—"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatDate(row.createdAt)}
                        </td>
                        {(canUpdate || canDelete) && (
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              {renderRowActions(row, isFirst, isLast)}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Устгах уу?"
        description={`"${deleteTarget?.name}" албан тушаалыг устгах гэж байна. Энэ үйлдлийг буцаах боломжгүй.`}
        onConfirm={handleDeleteConfirm}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </>
  );
}
