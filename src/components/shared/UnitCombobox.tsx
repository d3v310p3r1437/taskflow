"use client";

import { useState, useRef, useEffect, useId } from "react";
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
  /** Open the list in the normal flow (pushes content down) — for scrolling dialogs, where an
   *  absolute dropdown would be clipped at the dialog edge. */
  inline?: boolean;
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
  inline = false,
  id,
  "aria-label": ariaLabel,
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // Highlighted option (RM-20): 0 = "all", 1..n = filtered units
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Scroll only after arrow-key moves (hover also sets `active`; scrolling then would fight the mouse)
  const kbNav = useRef(false);
  const listId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  // Inline list inside a scrolling container: bring the whole panel into view when it opens
  useEffect(() => {
    if (open && inline) panelRef.current?.scrollIntoView({ block: "nearest" });
  }, [open, inline]);

  const selected = units.find((u) => u.id === value);
  const filteredUnits = units.filter((u) =>
    u.name.toLowerCase().includes(query.toLowerCase())
  );
  const options: (string | undefined)[] = [undefined, ...filteredUnits.map((u) => u.id)];
  const optionId = (i: number) => `${listId}-opt-${i}`;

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

  // Keep the highlighted option visible while moving with the arrow keys
  useEffect(() => {
    if (!open || !kbNav.current) return;
    kbNav.current = false;
    document.getElementById(`${listId}-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);

  function openList() {
    // Start on the current selection
    const i = options.indexOf(value);
    setActive(i < 0 ? 0 : i);
    setOpen(true);
  }

  function close(returnFocus: boolean) {
    setOpen(false);
    setQuery("");
    if (returnFocus) triggerRef.current?.focus();
  }

  function select(id: string | undefined) {
    close(true);
    onChange(id);
  }

  function onSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const last = options.length - 1;
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) kbNav.current = true;
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); setActive((i) => Math.min(i + 1, last)); break;
      case "ArrowUp":   e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); break;
      case "Home":      e.preventDefault(); setActive(0); break;
      case "End":       e.preventDefault(); setActive(last); break;
      case "Enter":
        e.preventDefault();
        // No match → do nothing (picking "all" here would silently clear the value)
        if (query && filteredUnits.length === 0) break;
        select(options[Math.min(active, last)]);
        break;
      case "Tab":       close(false); break;
    }
  }

  const optionClass = (isActive: boolean, isSelected: boolean) => cn(
    "flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-sm",
    isActive && "bg-muted",
    isSelected && "text-primary font-medium",
  );

  return (
    <div
      ref={ref}
      data-combobox-open={open || undefined}
      className={cn("relative", block ? "block w-full" : "inline-block", className)}
      onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); close(true); } }}
    >
      <button
        ref={triggerRef}
        type="button"
        id={id}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={(e) => { if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); openList(); } }}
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
        <div ref={panelRef} className={cn(inline ? "relative mt-1 w-full rounded-lg border border-border bg-card" : "absolute left-0 top-full z-50 mt-1 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card shadow-lg", !inline && (block ? "w-full min-w-64" : "w-64"))}>
          <div className="p-2 border-b border-border">
            {/* Typing filters the list (typeahead); arrows move the highlight, Enter picks */}
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={optionId(Math.min(active, options.length - 1))}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(e.target.value ? 1 : 0); }}
              onKeyDown={onSearchKeyDown}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder.replace(/…$/, "")}
              className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary/50"
            />
          </div>
          {filteredUnits.length === 0 && (
            <p role="status" className="px-3 pt-2 text-xs text-muted-foreground">{emptyText}</p>
          )}
          <div id={listId} role="listbox" aria-label={ariaLabel ?? allLabel} className="max-h-52 overflow-auto py-1">
            <div
              id={optionId(0)}
              role="option"
              aria-selected={!value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(undefined)}
              onMouseEnter={() => setActive(0)}
              className={optionClass(active === 0, !value)}
            >
              <Check className={cn("h-3.5 w-3.5 shrink-0", !value ? "opacity-100" : "opacity-0")} />
              {allLabel}
            </div>
            {filteredUnits.map((u, idx) => {
              const i = idx + 1;
              return (
                <div
                  key={u.id}
                  id={optionId(i)}
                  role="option"
                  aria-selected={value === u.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(u.id)}
                  onMouseEnter={() => setActive(i)}
                  className={cn(optionClass(active === i, value === u.id), "justify-between")}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Check className={cn("h-3.5 w-3.5 shrink-0", value === u.id ? "opacity-100" : "opacity-0")} />
                    <span className="truncate">{u.name}</span>
                  </span>
                  {u.count !== undefined && (
                    <span className="shrink-0 text-xs text-muted-foreground">{u.count}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
