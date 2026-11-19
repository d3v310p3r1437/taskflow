"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { HrDashboardFilters as Filters } from "@/server/actions/hr-dashboard";

type Unit = { id: string; name: string; count?: number };

interface Props {
  units: Unit[];
  filters: Filters;
}

function pad(n: number) {
  return n.toString().padStart(2, "0");
}

function fmtDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const PRESETS = [
  {
    key: "year",
    label: "Энэ жил",
    getDates: () => {
      const t = new Date();
      return { dateFrom: `${t.getFullYear()}-01-01`, dateTo: fmtDate(t) };
    },
  },
  {
    key: "month",
    label: "Энэ сар",
    getDates: () => {
      const t = new Date();
      return {
        dateFrom: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-01`,
        dateTo: fmtDate(t),
      };
    },
  },
  {
    key: "last30",
    label: "Сүүлийн 30 хоног",
    getDates: () => {
      const t = new Date();
      const f = new Date(t.getTime() - 30 * 24 * 60 * 60 * 1000);
      return { dateFrom: fmtDate(f), dateTo: fmtDate(t) };
    },
  },
  {
    key: "all",
    label: "Бүх цаг",
    getDates: () => ({ dateFrom: "1900-01-01", dateTo: "9999-12-31" }),
  },
] as const;

function detectPreset(dateFrom: string, dateTo: string): string | null {
  for (const p of PRESETS) {
    const expected = p.getDates();
    if (expected.dateFrom === dateFrom && expected.dateTo === dateTo) return p.key;
  }
  return null;
}

export function HrDashboardFilters({ units, filters }: Props) {
  const router = useRouter();

  const [unitOpen, setUnitOpen] = useState(false);
  const [unitQuery, setUnitQuery] = useState("");
  const unitRef = useRef<HTMLDivElement>(null);

  const [localDateFrom, setLocalDateFrom] = useState(filters.dateFrom);
  const [localDateTo, setLocalDateTo] = useState(filters.dateTo);

  const activePreset = detectPreset(filters.dateFrom, filters.dateTo);
  const selectedUnit = units.find((u) => u.id === filters.orgUnitId);
  const filteredUnits = units.filter((u) =>
    u.name.toLowerCase().includes(unitQuery.toLowerCase())
  );

  // Close dropdown when clicking outside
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
    const next: Record<string, string> = {};
    const merged = { ...filters, ...overrides };
    if (merged.orgUnitId) next.orgUnitId = merged.orgUnitId;
    if (merged.gender) next.gender = merged.gender;
    if (merged.dateFrom) next.dateFrom = merged.dateFrom;
    if (merged.dateTo) next.dateTo = merged.dateTo;
    router.push(`/hr?${new URLSearchParams({ ...next, tab: "dashboard" }).toString()}`);
  }

  function handleUnitSelect(id: string | undefined) {
    setUnitOpen(false);
    setUnitQuery("");
    push({ orgUnitId: id });
  }

  function handlePreset(preset: (typeof PRESETS)[number]) {
    const dates = preset.getDates();
    setLocalDateFrom(dates.dateFrom);
    setLocalDateTo(dates.dateTo);
    push(dates);
  }

  function handleDateBlur() {
    if (localDateFrom && localDateTo && localDateFrom <= localDateTo) {
      push({ dateFrom: localDateFrom, dateTo: localDateTo });
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {/* Unit combobox */}
        <div ref={unitRef} className="relative">
          <button
            onClick={() => setUnitOpen((o) => !o)}
            className={cn(
              "flex h-9 min-w-[160px] items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 text-sm transition-colors hover:border-primary/50 hover:bg-muted",
              unitOpen && "border-primary/50 bg-muted"
            )}
          >
            <span className={cn("truncate max-w-[180px]", !selectedUnit && "text-muted-foreground")}>
              {selectedUnit?.name ?? "Бүгд нэгж"}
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
                    !filters.orgUnitId && "text-primary font-medium"
                  )}
                >
                  <Check className={cn("h-3.5 w-3.5 shrink-0", !filters.orgUnitId ? "opacity-100" : "opacity-0")} />
                  Бүгд нэгж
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
                      filters.orgUnitId === u.id && "text-primary font-medium"
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Check className={cn("h-3.5 w-3.5 shrink-0", filters.orgUnitId === u.id ? "opacity-100" : "opacity-0")} />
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

        {/* Gender */}
        <select
          value={filters.gender ?? ""}
          onChange={(e) => push({ gender: e.target.value || undefined })}
          className="h-9 rounded-lg border border-border bg-background px-3 text-sm transition-colors hover:border-primary/50 focus:border-primary/50 focus:outline-none"
        >
          <option value="">Бүгд хүйс</option>
          <option value="male">Эрэгтэй</option>
          <option value="female">Эмэгтэй</option>
        </select>
      </div>

      {/* Date range */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Quick preset buttons */}
        <div className="flex items-center gap-1">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => handlePreset(p)}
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

        <span className="text-muted-foreground/50 text-xs">|</span>

        {/* Manual date inputs */}
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={localDateFrom}
            onChange={(e) => setLocalDateFrom(e.target.value)}
            onBlur={handleDateBlur}
            className="h-8 rounded-md border border-border bg-background px-2 text-xs focus:border-primary/50 focus:outline-none"
          />
          <span className="text-xs text-muted-foreground">—</span>
          <input
            type="date"
            value={localDateTo}
            onChange={(e) => setLocalDateTo(e.target.value)}
            onBlur={handleDateBlur}
            className="h-8 rounded-md border border-border bg-background px-2 text-xs focus:border-primary/50 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
