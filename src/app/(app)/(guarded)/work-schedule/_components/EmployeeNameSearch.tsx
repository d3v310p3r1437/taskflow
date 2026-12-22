"use client";

import { Search } from "lucide-react";

/** Name filter shared by the two schedule reports (filters the loaded rows, no server call). */
export function EmployeeNameSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Ажилтны нэрээр хайх"
        placeholder="Ажилтны нэрээр хайх"
        className="h-8 w-56 rounded-lg border border-border bg-card pl-8 pr-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
    </div>
  );
}
