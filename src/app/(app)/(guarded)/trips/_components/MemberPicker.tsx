"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";

export type Person = { id: string; name: string };

/** Searchable multi-select of employees: chosen people as removable chips, the rest as a checkbox list. */
export function MemberPicker({ people, value, onChange, error }: {
  people: Person[]; value: string[]; onChange: (ids: string[]) => void; error?: string;
}) {
  const [q, setQ] = useState("");
  const words = q.trim().toLocaleLowerCase("mn").split(/\s+/).filter(Boolean);
  const shown = people.filter((p) => words.every((w) => p.name.toLocaleLowerCase("mn").includes(w)));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  return (
    <fieldset className="space-y-2" aria-describedby={error ? "trip-members-error" : undefined}>
      <legend className="text-sm font-medium text-foreground">Явах хүмүүс <span className="text-danger-emphasis">*</span></legend>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" data-testid="trip-members-chosen">
          {people.filter((p) => value.includes(p.id)).map((p) => (
            <li key={p.id} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs">
              {p.name}
              <button type="button" onClick={() => toggle(p.id)} aria-label={`${p.name}-г хасах`} className="text-muted-foreground hover:text-danger-emphasis">
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ажилтны нэрээр хайх..."
        aria-label="Ажилтны нэрээр хайх" aria-invalid={error ? true : undefined} />
      <div className="max-h-52 overflow-y-auto rounded-md border border-border">
        {shown.length === 0
          ? <p className="p-3 text-center text-sm text-muted-foreground">Ийм нэртэй ажилтан олдсонгүй</p>
          : shown.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-muted">
              <input type="checkbox" checked={value.includes(p.id)} onChange={() => toggle(p.id)} /> {p.name}
            </label>
          ))}
      </div>
      {error && <p id="trip-members-error" role="alert" className="text-xs text-danger-emphasis">{error}</p>}
    </fieldset>
  );
}
