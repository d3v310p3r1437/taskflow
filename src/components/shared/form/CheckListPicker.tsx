"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";

export type PickItem = { id: string; name: string };

/** Searchable multi-select: chosen items as removable chips, everything as a checkbox list. */
export function CheckListPicker({ id, legend, required, items, value, onChange, error, searchLabel, emptyText }: {
  id: string; legend: string; required?: boolean; items: PickItem[]; value: string[]; onChange: (ids: string[]) => void;
  error?: string; searchLabel: string; emptyText: string;
}) {
  const [q, setQ] = useState("");
  const words = q.trim().toLocaleLowerCase("mn").split(/\s+/).filter(Boolean);
  const shown = items.filter((p) => words.every((w) => p.name.toLocaleLowerCase("mn").includes(w)));
  const toggle = (item: string) => onChange(value.includes(item) ? value.filter((v) => v !== item) : [...value, item]);

  return (
    <fieldset className="min-w-0 space-y-2" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="text-sm font-medium text-foreground">{legend} {required && <span className="text-danger-emphasis">*</span>}</legend>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" data-testid={`${id}-chosen`}>
          {items.filter((p) => value.includes(p.id)).map((p) => (
            <li key={p.id} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs">
              {p.name}
              <button type="button" onClick={() => toggle(p.id)} aria-label={`${p.name}-г хасах`} className="text-muted-foreground hover:text-danger-emphasis">
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`${searchLabel}...`}
        aria-label={searchLabel} aria-invalid={error ? true : undefined} />
      <div className="max-h-52 overflow-y-auto rounded-md border border-border">
        {shown.length === 0
          ? <p className="p-3 text-center text-sm text-muted-foreground">{emptyText}</p>
          : shown.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-muted">
              <input type="checkbox" checked={value.includes(p.id)} onChange={() => toggle(p.id)} /> {p.name}
            </label>
          ))}
      </div>
      {error && <p id={`${id}-error`} role="alert" className="text-xs text-danger-emphasis">{error}</p>}
    </fieldset>
  );
}
