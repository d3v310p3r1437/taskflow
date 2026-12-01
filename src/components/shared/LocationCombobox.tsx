"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { inputClass } from "./form/FormField";

interface LocationComboboxProps {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  disabled?: boolean;
  id?: string;
}

export function LocationCombobox({
  value,
  onChange,
  options,
  placeholder = "Хайх эсвэл бичих...",
  disabled = false,
  id,
}: LocationComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep query in sync when value changes externally (e.g. cascade reset)
  useEffect(() => {
    setQuery(value);
  }, [value]);

  const filtered = query.trim()
    ? options.filter((o) => o.toLowerCase().includes(query.toLowerCase()))
    : options;

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value;
    setQuery(v);
    onChange(v); // free text: propagate immediately
    setOpen(true);
  }

  function handleSelect(option: string) {
    setQuery(option);
    onChange(option);
    setOpen(false);
    inputRef.current?.blur();
  }

  function handleClear(e: React.MouseEvent) {
    e.stopPropagation();
    setQuery("");
    onChange("");
    inputRef.current?.focus();
  }

  const handleOutsideClick = useCallback((e: MouseEvent) => {
    if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
      setOpen(false);
    }
  }, []);

  useEffect(() => {
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [handleOutsideClick]);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          value={query}
          onChange={handleInputChange}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="off"
          className={cn(inputClass, "pr-14")}
        />
        <div className="absolute inset-y-0 right-0 flex items-center pr-2 gap-0.5">
          {query && (
            <button
              aria-label="Сонголтыг цэвэрлэх"
              type="button"
              onClick={handleClear}
              className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
              tabIndex={-1}
            >
              <X className="h-3 w-3" />
            </button>
          )}
          <button
            aria-label="Жагсаалтыг нээх"
            type="button"
            onClick={() => { setOpen((o) => !o); inputRef.current?.focus(); }}
            className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            tabIndex={-1}
          >
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
          </button>
        </div>
      </div>

      {open && filtered.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-56 w-full overflow-auto rounded-md border border-border bg-popover py-1 shadow-md text-sm">
          {filtered.map((option) => (
            <li key={option}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()} // prevent input blur before click
                onClick={() => handleSelect(option)}
                className={cn(
                  "w-full px-3 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground",
                  option === value && "bg-accent/50 font-medium text-accent-foreground"
                )}
              >
                {option}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
