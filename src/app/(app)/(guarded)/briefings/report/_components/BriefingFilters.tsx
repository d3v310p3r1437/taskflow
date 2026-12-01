"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { ubToday } from "@/lib/utils/tz";

interface Filters {
  startDate: string;
  endDate:   string;
  unitId?:   string;
}

interface Props {
  units:   { id: string; name: string; count?: number }[];
  filters: Filters;
  scope:   "org" | "unit" | "self";
}

function pad(n: number) {
  return n.toString().padStart(2, "0");
}
/** "yyyy-MM-dd" shifted by `days` (pure calendar arithmetic, no time zone involved). */
function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// BRIEF-006: presets use the Ulaanbaatar calendar day (same as the server), not the browser's zone.
const PRESETS = [
  {
    key: "month",
    label: "Энэ сар",
    getDates: () => {
      const today = ubToday();
      const y = Number(today.slice(0, 4));
      const m = Number(today.slice(5, 7));
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return { startDate: `${y}-${pad(m)}-01`, endDate: `${y}-${pad(m)}-${pad(last)}` };
    },
  },
  {
    key: "last7",
    label: "Сүүлийн 7 хоног",
    getDates: () => {
      const today = ubToday();
      return { startDate: addDays(today, -6), endDate: today };
    },
  },
  {
    key: "last30",
    label: "Сүүлийн 30 хоног",
    getDates: () => {
      const today = ubToday();
      return { startDate: addDays(today, -29), endDate: today };
    },
  },
] as const;

function detectPreset(start: string, end: string): string | null {
  for (const p of PRESETS) {
    const d = p.getDates();
    if (d.startDate === start && d.endDate === end) return p.key;
  }
  return null;
}

export function BriefingFilters({ units, filters, scope }: Props) {
  const router = useRouter();

  const [unitOpen, setUnitOpen]   = useState(false);
  const [unitQuery, setUnitQuery] = useState("");
  const unitRef = useRef<HTMLDivElement>(null);

  const [localStart, setLocalStart] = useState(filters.startDate);
  const [localEnd,   setLocalEnd]   = useState(filters.endDate);

  const activePreset   = detectPreset(filters.startDate, filters.endDate);
  const selectedUnit   = units.find((u) => u.id === filters.unitId);
  const filteredUnits  = units.filter((u) =>
    u.name.toLowerCase().includes(unitQuery.toLowerCase())
  );

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (unitRef.current && !unitRef.current.contains(e.target as Node)) {
        setUnitOpen(false);
        setUnitQuery("");
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  function push(overrides: Partial<Filters>) {
    const merged = { ...filters, ...overrides };
    const params: Record<string, string> = {
      startDate: merged.startDate,
      endDate:   merged.endDate,
    };
    if (merged.unitId) params.unitId = merged.unitId;
    router.push(`/briefings/report?${new URLSearchParams(params).toString()}`);
  }

  function handleUnitSelect(id: string | undefined) {
    setUnitOpen(false);
    setUnitQuery("");
    push({ unitId: id });
  }

  function handleDateBlur() {
    if (localStart && localEnd && localStart <= localEnd) {
      push({ startDate: localStart, endDate: localEnd });
    }
  }

  const allLabel = scope === "org" ? "Бүгд нэгж" : scope === "unit" ? "Бүгд удирдах нэгж" : "Өөрийн бүртгэл";

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm space-y-3">
      {units.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <div ref={unitRef} className="relative">
            <button
              onClick={() => setUnitOpen((o) => !o)}
              className={cn(
                "flex h-9 min-w-[160px] items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 text-sm transition-colors hover:border-primary/50 hover:bg-muted",
                unitOpen && "border-primary/50 bg-muted"
              )}
            >
              <span className={cn("truncate max-w-[180px]", !selectedUnit && "text-muted-foreground")}>
                {selectedUnit?.name ?? allLabel}
              </span>
              <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", unitOpen && "rotate-180")} />
            </button>

            {unitOpen && (
              <div className="absolute left-0 top-full z-50 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card shadow-lg">
                <div className="p-2 border-b border-border">
                  <input
                    autoFocus
                    value={unitQuery}
                    onChange={(e) => setUnitQuery(e.target.value)}
                    placeholder="Нэгж хайх…"
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary/50"
                  />
                </div>
                <div className="max-h-52 overflow-auto py-1">
                  <button
                    onClick={() => handleUnitSelect(undefined)}
                    className={cn(
                      "flex w-full items-center gap-2 px-3 py-1.5 text-sm hover:bg-muted",
                      !filters.unitId && "text-primary font-medium"
                    )}
                  >
                    <Check className={cn("h-3.5 w-3.5 shrink-0", !filters.unitId ? "opacity-100" : "opacity-0")} />
                    {allLabel}
                  </button>
                  {filteredUnits.length === 0 && (
                    <p className="px-3 py-2 text-xs text-muted-foreground">Нэгж олдсонгүй</p>
                  )}
                  {filteredUnits.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => handleUnitSelect(u.id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 px-3 py-1.5 text-sm hover:bg-muted",
                        filters.unitId === u.id && "text-primary font-medium"
                      )}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Check className={cn("h-3.5 w-3.5 shrink-0", filters.unitId === u.id ? "opacity-100" : "opacity-0")} />
                        <span className="truncate">{u.name}</span>
                      </span>
                      {u.count !== undefined && (
                        <span className="shrink-0 text-xs text-muted-foreground">{u.count}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => {
                const d = p.getDates();
                setLocalStart(d.startDate);
                setLocalEnd(d.endDate);
                push(d);
              }}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                activePreset === p.key
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        <span className="text-muted-foreground text-xs">|</span>

        <div className="flex items-center gap-2">
          <input
            aria-label="Эхлэх огноо"
            type="date"
            value={localStart}
            onChange={(e) => setLocalStart(e.target.value)}
            onBlur={handleDateBlur}
            className="h-8 rounded-md border border-border bg-background px-2 text-xs focus:border-primary/50 focus:outline-none"
          />
          <span className="text-xs text-muted-foreground">—</span>
          <input
            aria-label="Дуусах огноо"
            type="date"
            value={localEnd}
            onChange={(e) => setLocalEnd(e.target.value)}
            onBlur={handleDateBlur}
            className="h-8 rounded-md border border-border bg-background px-2 text-xs focus:border-primary/50 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
