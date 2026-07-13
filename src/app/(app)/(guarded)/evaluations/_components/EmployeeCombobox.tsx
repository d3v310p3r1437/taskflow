"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { ChevronDown, Search, Check, UserRound } from "lucide-react";
import type { EmployeeOption } from "@/server/actions/performance-evaluations";

interface Props {
  employees: EmployeeOption[];
  value:     string;
  onChange:  (id: string) => void;
  disabled?: boolean;
}

export function EmployeeCombobox({ employees, value, onChange, disabled }: Props) {
  const [open,   setOpen]   = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter((e) =>
      `${e.lastName} ${e.firstName}`.toLowerCase().includes(q),
    );
  }, [employees, search]);

  const selected = value ? employees.find((e) => e.id === value) : null;

  function pick(id: string) {
    onChange(id);
    setOpen(false);
    setSearch("");
  }

  return (
    <div ref={ref} className="relative">
      {/* Trigger */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none disabled:opacity-50 transition-colors ${
          open ? "ring-2 ring-primary/30 border-primary/50" : "hover:border-input/80"
        }`}
      >
        <span
          className={`flex items-center gap-2 min-w-0 ${
            selected ? "text-foreground" : "text-muted-foreground"
          }`}
        >
          <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate">
            {selected
              ? `${selected.lastName} ${selected.firstName}`
              : "— Ажилтан сонгоно уу —"}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* Dropdown — absolute, layout-д зай эзлэхгүй */}
      {open && (
        <div className="absolute z-[60] mt-1 w-full rounded-lg border border-border bg-card shadow-lg">
          <div className="p-2 border-b border-border">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                autoFocus
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Нэрээр хайх..."
                className="w-full rounded-md border border-border bg-background pl-8 pr-3 py-1.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
              />
            </div>
          </div>

          <div className="max-h-44 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                Ажилтан олдсонгүй.
              </p>
            ) : (
              filtered.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => pick(e.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-muted/50 transition-colors ${
                    e.id === value ? "bg-primary/10" : ""
                  }`}
                >
                  <div className="h-6 w-6 rounded-full bg-primary/20 flex items-center justify-center text-[10px] font-semibold text-primary shrink-0">
                    {`${e.lastName.charAt(0)}${e.firstName.charAt(0)}`.toUpperCase()}
                  </div>
                  <span className="flex-1 min-w-0 font-medium text-foreground">
                    {e.lastName} {e.firstName}
                  </span>
                  {e.id === value && (
                    <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
