"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ModalFrame } from "@/components/shared/ModalFrame";
import { groupShiftsByHours, hhmm } from "@/lib/work-schedule/shift-options";
import { setPositionAllowedShifts } from "@/server/actions/work-schedule";
import type { ShiftTypeItem } from "@/server/actions/work-schedule";

/**
 * U-18: pick the extra shift types a position may work. The default shift (chosen in the table)
 * is always offered, so it is shown checked and locked here.
 */
export function AllowedShiftsDialog({
  open,
  onClose,
  positionId,
  positionName,
  defaultShiftId,
  allowedIds,
  shiftTypes,
}: {
  open: boolean;
  onClose: () => void;
  positionId: string;
  positionName: string;
  defaultShiftId: string | null;
  allowedIds: string[];
  shiftTypes: ShiftTypeItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Mounted per edit (the parent renders it only while a position is being edited) — no reset effect.
  const [selected, setSelected] = useState<Set<string>>(() => new Set(allowedIds));

  const groups = groupShiftsByHours(shiftTypes.filter((s) => s.isActive));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleSave() {
    startTransition(async () => {
      const result = await setPositionAllowedShifts({
        positionId,
        shiftTypeIds: [...selected].filter((id) => id !== defaultShiftId),
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Нэмэлт цагууд хадгалагдлаа.");
      onClose();
      router.refresh();
    });
  }

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="Нэмэлт цагууд"
      description={`«${positionName}» албан тушаалын ажилтнуудад сарын хуваарьт эхэнд санал болгох цагууд. Бусад цаг «Бусад цаг…» хэсэгт хэвээр сонгогдоно.`}
      size="md"
      busy={isPending}
    >
      <div className="max-h-[60vh] space-y-4 overflow-y-auto px-6 py-4">
        {groups.length === 0 && (
          <p className="text-sm text-muted-foreground">Идэвхтэй цагийн төрөл алга.</p>
        )}
        {groups.map((g) => (
          <fieldset key={g.hours} className="space-y-1">
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</legend>
            {g.items.map((st) => {
              const isDefault = st.id === defaultShiftId;
              return (
                <label
                  key={st.id}
                  className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
                >
                  <input
                    type="checkbox"
                    checked={isDefault || selected.has(st.id)}
                    disabled={isDefault || isPending}
                    onChange={() => toggle(st.id)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span
                    aria-hidden="true"
                    className="size-3 shrink-0 rounded-sm bg-muted"
                    style={st.color ? { background: st.color } : undefined}
                  />
                  <span className="min-w-0 flex-1 truncate font-medium text-foreground">{st.name}</span>
                  <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
                    {hhmm(st.startTime)}–{hhmm(st.endTime)}
                  </span>
                  {isDefault && <span className="shrink-0 text-xs text-muted-foreground">(default)</span>}
                </label>
              );
            })}
          </fieldset>
        ))}
      </div>
      <div className="flex justify-end gap-3 border-t border-border px-6 py-4">
        <button
          type="button"
          onClick={onClose}
          disabled={isPending}
          className="rounded-lg border border-input px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
        >
          Болих
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={isPending}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {isPending ? "Хадгалж байна..." : "Хадгалах"}
        </button>
      </div>
    </ModalFrame>
  );
}
