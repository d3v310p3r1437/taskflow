"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { ChevronDown, Search, Check, UserRound } from "lucide-react";
import { formatShortName } from "@/lib/utils/format-short-name";
import type { OrgUserOption } from "@/server/actions/service-requests";

interface Props {
  users:    OrgUserOption[];
  value:    string;
  onChange: (id: string) => void;
  disabled?: boolean;
}

export function AssigneeSelector({ users, value, onChange, disabled }: Props) {
  const [open,       setOpen]       = useState(false);
  const [search,     setSearch]     = useState("");
  const [unitFilter, setUnitFilter] = useState<string | null>(null);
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

  const units = useMemo(() => {
    const map = new Map<string, { id: string; name: string; orderIndex: number; count: number }>();
    for (const u of users) {
      if (u.unitId && u.unitName) {
        const entry = map.get(u.unitId);
        if (entry) {
          entry.count++;
        } else {
          map.set(u.unitId, {
            id:         u.unitId,
            name:       u.unitName,
            orderIndex: u.unitOrderIndex ?? 0,
            count:      1,
          });
        }
      }
    }
    return [...map.values()].sort(
      (a, b) => a.orderIndex - b.orderIndex || a.name.localeCompare(b.name),
    );
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (unitFilter && u.unitId !== unitFilter) return false;
      if (q) {
        const name = `${u.lastName} ${u.firstName}`.toLowerCase();
        const unit = (u.unitName ?? "").toLowerCase();
        if (!name.includes(q) && !unit.includes(q)) return false;
      }
      return true;
    });
  }, [users, unitFilter, search]);

  const selected = value ? users.find((u) => u.id === value) : null;
  const displayLabel = selected
    ? `${formatShortName(selected.lastName, selected.firstName)}${selected.unitName ? ` (${selected.unitName})` : ""}`
    : null;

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
        className={`w-full flex items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50 transition-colors ${
          open ? "ring-2 ring-primary/30 border-primary/50" : ""
        }`}
      >
        <span className={`flex items-center gap-2 min-w-0 ${displayLabel ? "text-foreground" : "text-muted-foreground"}`}>
          <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{displayLabel ?? "— Ажилтан сонгоно уу —"}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card shadow-lg">
          {/* Search */}
          <div className="p-2 border-b border-border">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                autoFocus
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Нэр, нэгжээр хайх..."
                className="w-full rounded-md border border-border bg-background pl-8 pr-3 py-1.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
              />
            </div>
          </div>

          {/* Unit filter pills */}
          {units.length > 0 && (
            <div className="flex flex-wrap gap-1 px-2 py-1.5 border-b border-border">
              <button
                type="button"
                onClick={() => setUnitFilter(null)}
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                  unitFilter === null
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-muted/70"
                }`}
              >
                Бүгд {users.length}
              </button>
              {units.map((unit) => (
                <button
                  key={unit.id}
                  type="button"
                  onClick={() => setUnitFilter(unitFilter === unit.id ? null : unit.id)}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                    unitFilter === unit.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-muted/70"
                  }`}
                >
                  {unit.name} {unit.count}
                </button>
              ))}
            </div>
          )}

          {/* User list */}
          <div className="max-h-56 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                Ажилтан олдсонгүй.
              </p>
            ) : (
              filtered.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => pick(u.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors hover:bg-muted/50 ${
                    u.id === value ? "bg-primary/10" : ""
                  }`}
                >
                  {u.avatarUrl ? (
                    <img
                      src={u.avatarUrl}
                      alt=""
                      className="h-6 w-6 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div className="h-6 w-6 rounded-full bg-primary/20 flex items-center justify-center text-[10px] font-semibold text-primary shrink-0">
                      {`${u.lastName.charAt(0)}${u.firstName.charAt(0)}`.toUpperCase()}
                    </div>
                  )}
                  <span className="flex-1 min-w-0">
                    <span className="font-medium text-foreground">
                      {formatShortName(u.lastName, u.firstName)}
                    </span>
                    {u.unitName && (
                      <span className="ml-1.5 text-xs text-muted-foreground">{u.unitName}</span>
                    )}
                  </span>
                  {u.id === value && (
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
