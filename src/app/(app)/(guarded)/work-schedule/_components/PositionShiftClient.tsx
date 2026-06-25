"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search, Check } from "lucide-react";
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

  const filtered = search.trim()
    ? assignments.filter((a) => a.positionName.toLowerCase().includes(search.toLowerCase()))
    : assignments;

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
      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Албан тушаалаар хайх..."
          className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2.5 text-sm placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 transition-shadow"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Албан тушаал</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Цагийн төрөл (default)</th>
              <th className="w-8 px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                  Албан тушаал олдсонгүй.
                </td>
              </tr>
            )}
            {filtered.map((row) => {
              const isSavingThis = saving === row.positionId;
              return (
                <tr key={row.positionId} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 font-medium text-foreground">{row.positionName}</td>
                  <td className="px-4 py-3">
                    <select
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
        Сонголт хийсний дараа автоматаар хадгалагдана.
      </p>
    </div>
  );
}
