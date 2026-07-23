"use client";

import { useState } from "react";
import { Search, Ban } from "lucide-react";
import { Input } from "@/components/ui/input";
import { resolveBadgeIcon } from "@/lib/badges/icons";
import { cn } from "@/lib/utils";

interface IconPickerProps {
  value:       string;
  onChange:    (v: string) => void;
  names:       readonly string[];
  allowEmpty?: boolean; // "чимэглэлгүй" сонголт (tier deco-д)
  allowEmoji?: boolean; // эможи/custom текст оруулах (цөм icon-д)
}

export function IconPicker({ value, onChange, names, allowEmpty, allowEmoji }: IconPickerProps) {
  const [q, setQ] = useState("");
  const filtered = q
    ? names.filter((n) => n.toLowerCase().includes(q.toLowerCase()))
    : names;

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Icon хайх..."
          className="h-8 pl-7 text-xs"
        />
      </div>

      <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto rounded-md border border-border bg-background p-2">
        {allowEmpty && (
          <button
            type="button"
            onClick={() => onChange("")}
            title="Чимэглэлгүй"
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-md border",
              value === "" ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted",
            )}
          >
            <Ban className="h-4 w-4 text-muted-foreground" />
          </button>
        )}
        {filtered.map((name) => {
          const Ico = resolveBadgeIcon(name);
          if (!Ico) return null;
          return (
            <button
              key={name}
              type="button"
              onClick={() => onChange(name)}
              title={name}
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-md border",
                value === name ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted",
              )}
            >
              <Ico className="h-4 w-4" />
            </button>
          );
        })}
      </div>

      {allowEmoji && (
        <Input
          value={resolveBadgeIcon(value) ? "" : value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="эсвэл эможи бичих (🏅)"
          maxLength={8}
          className="h-8 text-xs"
        />
      )}
    </div>
  );
}
