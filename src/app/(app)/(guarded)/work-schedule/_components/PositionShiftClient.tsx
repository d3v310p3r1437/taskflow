"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search, Check, Pencil } from "lucide-react";
import { AllowedShiftsDialog } from "./AllowedShiftsDialog";
import { assignShiftToPosition } from "@/server/actions/work-schedule";
import type { PositionShiftAssignment, ShiftTypeItem } from "@/server/actions/work-schedule";

interface Props {
  assignments: PositionShiftAssignment[];
  shiftTypes:  ShiftTypeItem[];
}

export function PositionShiftClient({ assignments, shiftTypes }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [showUnconfiguredOnly, setShowUnconfiguredOnly] = useState(false);
  const [editing, setEditing] = useState<PositionShiftAssignment | null>(null);
  const shiftById = new Map(shiftTypes.map((st) => [st.id, st]));

  const unconfiguredCount = assignments.filter((a) => !a.shiftTypeId).length;

  const filtered = assignments.filter((a) => {
    const matchSearch = !search.trim() || a.positionName.toLowerCase().includes(search.toLowerCase());
    const matchFilter = !showUnconfiguredOnly || !a.shiftTypeId;
    return matchSearch && matchFilter;
  });

  function handleChange(positionId: string, shiftTypeId: string) {
    setSaving(positionId);
    startTransition(async () => {
      const result = await assignShiftToPosition({
        positionId,
        shiftTypeId: shiftTypeId === "" ? null : shiftTypeId,
      });
      if (!result.ok) {
        toast.error(result.error);
      } else {
        toast.success("Тохиргоо хадгалагдлаа.");
        router.refresh();
      }
      setSaving(null);
    });
  }

  return (
    <div className="space-y-4">
      {/* Search + filter */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Албан тушаалаар хайх..."
            className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2.5 text-sm placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 transition-shadow"
          />
        </div>
        <button
          onClick={() => setShowUnconfiguredOnly((v) => !v)}
          className={`whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
            showUnconfiguredOnly
              ? "border-warning bg-warning-subtle text-warning-emphasis"
              : "border-border bg-background text-muted-foreground hover:bg-muted/30"
          }`}
        >
          {showUnconfiguredOnly ? "Тохируулаагүй" : "Бүгд"}
          {unconfiguredCount > 0 && (
            <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs ${showUnconfiguredOnly ? "bg-warning/20" : "bg-muted"}`}>
              {unconfiguredCount}
            </span>
          )}
        </button>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="sticky left-0 z-10 bg-muted px-4 py-3 text-left font-medium text-muted-foreground">Албан тушаал</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Цагийн төрөл (default)</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Нэмэлт цагууд</th>
              <th className="w-8 px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                  Албан тушаал олдсонгүй.
                </td>
              </tr>
            )}
            {filtered.map((row) => {
              const isSavingThis = saving === row.positionId;
              const isUnconfigured = !row.shiftTypeId;
              return (
                <tr key={row.positionId} className={`border-b border-border last:border-0 hover:bg-muted/30 transition-colors ${isUnconfigured ? "bg-warning-subtle/50" : ""}`}>
                  <td className={`sticky left-0 z-10 px-4 py-3 font-medium text-foreground ${isUnconfigured ? "bg-warning-subtle" : "bg-card"}`}>
                    {row.positionName}
                    {isUnconfigured && (
                      <span className="ml-2 inline-flex items-center rounded-full bg-warning-subtle px-1.5 py-0.5 text-xs font-medium text-warning-emphasis">
                        тохируулаагүй
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`${row.positionName} — default цагийн төрөл`}
                      disabled={isPending}
                      value={row.shiftTypeId ?? ""}
                      onChange={(e) => handleChange(row.positionId, e.target.value)}
                      className="w-full max-w-xs rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:opacity-50"
                    >
                      <option value="">— Тохируулаагүй —</option>
                      {shiftTypes.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name} ({st.startTime.slice(0, 5)}–{st.endTime.slice(0, 5)})
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    {/* U-18: extra shift types offered first in the monthly schedule */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.allowedShiftTypeIds.map((id) => {
                        const st = shiftById.get(id);
                        if (!st) return null;
                        return (
                          <span key={id} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-foreground">
                            <span aria-hidden="true" className="size-2 rounded-full bg-muted" style={st.color ? { background: st.color } : undefined} />
                            {st.name}
                          </span>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setEditing(row)}
                        disabled={isPending}
                        aria-label={`${row.positionName} — нэмэлт цагууд засах`}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                      >
                        <Pencil className="h-3 w-3" />
                        {row.allowedShiftTypeIds.length ? "Засах" : "Нэмэх"}
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {isSavingThis && (
                      <Check className="h-4 w-4 animate-pulse text-primary" />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted-foreground">
        Default цаг сонгосны дараа автоматаар хадгалагдана. «Нэмэлт цагууд» нь сарын хуваарийн нүдэнд default цагийн хамт эхэнд гарна; бусад цаг «Бусад цаг…» хэсэгт үлдэнэ.
      </p>

      {editing && (
        <AllowedShiftsDialog
          open
          onClose={() => setEditing(null)}
          positionId={editing.positionId}
          positionName={editing.positionName}
          defaultShiftId={editing.shiftTypeId}
          allowedIds={editing.allowedShiftTypeIds}
          shiftTypes={shiftTypes}
        />
      )}
    </div>
  );
}
