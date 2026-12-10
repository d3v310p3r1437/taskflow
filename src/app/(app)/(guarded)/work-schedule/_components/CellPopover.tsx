"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, ChevronDown } from "lucide-react";
import { groupShiftsByHours, splitShiftOptions, hhmm } from "@/lib/work-schedule/shift-options";
import { cn } from "@/lib/utils";
import type { ScheduleEntryCell, ScheduleShiftType } from "@/server/actions/monthly-schedule";

interface CellPopoverProps {
  children: React.ReactNode;
  entry: ScheduleEntryCell | undefined;
  shiftTypes: ScheduleShiftType[];
  /** U-18: this employee's own shift types, offered first; [] = all */
  allowedShiftTypeIds?: string[];
  disabled?: boolean;
  onSelect: (shiftTypeId: string | null, isDayOff: boolean) => void;
  onClear: () => void;
}

const POPOVER_HEIGHT = 340; // max popover height in px (the list scrolls inside)
const POPOVER_WIDTH = 256;

export function CellPopover({
  children,
  entry,
  shiftTypes,
  allowedShiftTypeIds = [],
  disabled,
  onSelect,
  onClear,
}: CellPopoverProps) {
  const [open, setOpen]           = useState(false);
  const [showOthers, setShowOthers] = useState(false);
  const { primary, others } = splitShiftOptions(shiftTypes, allowedShiftTypeIds);
  const currentInOthers = !!entry?.shiftTypeId && others.some((s) => s.id === entry.shiftTypeId);
  // Rendered in a portal with fixed coordinates: the matrix is its own scroll container, so an
  // absolutely positioned popover used to be clipped by it (and opening «Бусад цаг» scrolled the table).
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    // the anchor moves when the page or the matrix scrolls — close instead of drifting
    const close = (e: Event) => { if (!popRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleToggle = () => {
    if (disabled) return;
    if (!open && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      const left = Math.min(Math.max(8, rect.left + rect.width / 2 - POPOVER_WIDTH / 2), window.innerWidth - POPOVER_WIDTH - 8);
      setPos(window.innerHeight - rect.bottom < POPOVER_HEIGHT && rect.top > POPOVER_HEIGHT
        ? { left, bottom: window.innerHeight - rect.top + 4 }
        : { left, top: rect.bottom + 4 });
    }
    if (!open) setShowOthers(currentInOthers);
    setOpen((v) => !v);
  };

  const renderGroups = (list: ScheduleShiftType[]) =>
    groupShiftsByHours(list).map((g) => (
      <div key={g.hours} className="py-0.5">
        <p className="px-2 pb-0.5 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</p>
        {g.items.map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => handle(st.id, false)}
            className={cn(
              "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent",
              entry?.shiftTypeId === st.id && !entry?.isDayOff && "bg-accent font-medium",
            )}
          >
            <span
              aria-hidden="true"
              className="size-3 shrink-0 rounded-sm bg-muted"
              style={st.color ? { background: st.color } : undefined}
            />
            <span className="min-w-0 flex-1 truncate">{st.name}</span>
            <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
              {hhmm(st.startTime)}–{hhmm(st.endTime)}
            </span>
          </button>
        ))}
      </div>
    ));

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
        onClick={handleToggle}
        onKeyDown={(e) => e.key === "Enter" && handleToggle()}
        className="outline-none"
      >
        {children}
      </div>

      {open && pos && createPortal(
        <div
          ref={popRef}
          role="dialog"
          aria-label="Ээлж сонгох"
          className="fixed z-50 w-64 max-h-[340px] overflow-y-auto rounded-md border bg-background p-2 shadow-lg"
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom }}
        >
          <p className="px-1 pb-1 text-xs font-medium text-muted-foreground">Ээлж сонгох</p>
          <div className="flex flex-col">
            {primary.length === 0 && (
              <p className="px-2 py-1 text-xs text-muted-foreground">Энэ албан тушаалд цаг тохируулаагүй.</p>
            )}
            {renderGroups(primary)}
          </div>

          {others.length > 0 && (
            <>
              <hr className="my-1.5 border-border" />
              <button
                type="button"
                aria-expanded={showOthers}
                onClick={() => setShowOthers((v) => !v)}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <ChevronDown className={cn("size-3.5 transition-transform", showOthers && "rotate-180")} />
                Бусад цаг… <span className="ml-auto tabular-nums">{others.length}</span>
              </button>
              {showOthers && <div className="flex flex-col">{renderGroups(others)}</div>}
            </>
          )}

          {entry && (
            <>
              <hr className="my-1.5 border-border" />
              <button
                type="button"
                onClick={handleClear}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm text-danger-emphasis transition-colors hover:bg-destructive/10"
              >
                <X className="size-3" />
                <span>Цэвэрлэх</span>
              </button>
            </>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
