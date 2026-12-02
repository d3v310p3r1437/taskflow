"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type UnitOption = { id: string; name: string; count?: number };

interface Props {
  units: UnitOption[];
  value?: string;
  onChange: (id: string | undefined) => void;
  allLabel?: string;
  searchPlaceholder?: string;
  /** Shown when the search matches nothing */
  emptyText?: string;
  /** Full-width trigger (forms / dialogs) instead of the compact filter look */
  block?: boolean;
  id?: string;
  "aria-label"?: string;
  className?: string;
}

/**
 * Нэгжээр шүүх combobox (хайлттай). Controlled — value + onChange.
 * ChildrenFilter (router push) ба ажилтан/хэрэглэгчийн хүснэгт (client state)
 * хоёулаа энэ нэг компонентыг дахин ашиглана.
 */
export function UnitCombobox({
  units,
  value,
  onChange,
  allLabel = "Бүгд нэгж",
  searchPlaceholder = "Нэгж хайх…",
  emptyText = "Нэгж олдсонгүй",
  block = false,
  id,
  "aria-label": ariaLabel,
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  const selected = units.find((u) => u.id === value);
  const filteredUnits = units.filter((u) =>
    u.name.toLowerCase().includes(query.toLowerCase())
  );

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  function select(id: string | undefined) {
    setOpen(false);
    setQuery("");
    onChange(id);
  }

  return (
    <div
      ref={ref}
      data-combobox-open={open || undefined}
      className={cn("relative", block ? "block w-full" : "inline-block", className)}
      onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); setQuery(""); } }}
    >
      <button
        type="button"
        id={id}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-10 items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 text-sm transition-colors hover:border-primary/50 hover:bg-muted",
          block ? "w-full" : "min-w-[180px]",
          open && "border-primary/50 bg-muted"
        )}
      >
        <span className={cn("truncate", !block && "max-w-[200px]", !selected && "text-muted-foreground")}>
          {selected?.name.trimStart() ?? allLabel}
        </span>
        <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className={cn("absolute left-0 top-full z-50 mt-1 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card shadow-lg", block ? "w-full min-w-64" : "w-64")}>
          <div className="p-2 border-b border-border">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder.replace(/…$/, "")}
              className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary/50"
            />
          </div>
          <div className="max-h-52 overflow-auto py-1">
            <button
              type="button"
              onClick={() => select(undefined)}
              className={cn(
                "flex w-full items-center gap-2 px-3 py-1.5 text-sm hover:bg-muted",
                !value && "text-primary font-medium"
              )}
            >
              <Check className={cn("h-3.5 w-3.5 shrink-0", !value ? "opacity-100" : "opacity-0")} />
              {allLabel}
            </button>
            {filteredUnits.length === 0 && (
              <p className="px-3 py-2 text-xs text-muted-foreground">{emptyText}</p>
            )}
            {filteredUnits.map((u) => (
              <button
                type="button"
                key={u.id}
                onClick={() => select(u.id)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 px-3 py-1.5 text-sm hover:bg-muted",
                  value === u.id && "text-primary font-medium"
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Check className={cn("h-3.5 w-3.5 shrink-0", value === u.id ? "opacity-100" : "opacity-0")} />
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
  );
}
