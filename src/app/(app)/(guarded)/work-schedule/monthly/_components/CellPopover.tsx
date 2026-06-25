"use client";

import { useEffect, useRef, useState } from "react";
import { Moon, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ScheduleEntryCell, ScheduleShiftType } from "@/server/actions/monthly-schedule";

interface CellPopoverProps {
  children: React.ReactNode;
  entry: ScheduleEntryCell | undefined;
  shiftTypes: ScheduleShiftType[];
  disabled?: boolean;
  onSelect: (shiftTypeId: string | null, isDayOff: boolean) => void;
  onClear: () => void;
}

export function CellPopover({
  children,
  entry,
  shiftTypes,
  disabled,
  onSelect,
  onClear,
}: CellPopoverProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const handle = (shiftTypeId: string | null, isDayOff: boolean) => {
    onSelect(shiftTypeId, isDayOff);
    setOpen(false);
  };

  const handleClear = () => {
    onClear();
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={(e) => !disabled && e.key === "Enter" && setOpen((v) => !v)}
        className="outline-none"
      >
        {children}
      </div>

      {open && (
        <div className="absolute z-50 left-1/2 -translate-x-1/2 top-full mt-1 w-52 rounded-md border bg-background shadow-lg p-2">
          <p className="px-1 pb-1 text-xs font-medium text-muted-foreground">Ээлж сонгох</p>
          <div className="flex flex-col gap-0.5">
            {shiftTypes.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => handle(st.id, false)}
                className={cn(
                  "flex items-center gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent",
                  entry?.shiftTypeId === st.id && !entry?.isDayOff && "bg-accent font-medium",
                )}
              >
                <span
                  className="size-3 shrink-0 rounded-sm"
                  style={{ background: st.color ?? "#6b7280" }}
                />
                <span className="truncate">{st.name}</span>
                <span className="ml-auto text-xs text-muted-foreground">{st.workHours}ц</span>
              </button>
            ))}
          </div>

          <hr className="my-1.5 border-border" />

          <button
            type="button"
            onClick={() => handle(null, true)}
            className={cn(
              "flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm transition-colors hover:bg-accent",
              entry?.isDayOff && "bg-accent font-medium",
            )}
          >
            <Moon className="size-3 text-blue-500" />
            <span>Амралт</span>
          </button>

          {entry && (
            <>
              <hr className="my-1.5 border-border" />
              <button
                type="button"
                onClick={handleClear}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm text-destructive transition-colors hover:bg-destructive/10"
              >
                <X className="size-3" />
                <span>Цэвэрлэх</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
