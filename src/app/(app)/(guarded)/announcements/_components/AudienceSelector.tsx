"use client";

import { useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ANNOUNCEMENT_AUDIENCE,
  ANNOUNCEMENT_AUDIENCE_LABELS,
  type AnnouncementAudience,
} from "@/db/schema/announcements";
import type { OrgUnitOption, UserOption } from "@/server/actions/announcements";

interface Props {
  audienceType: AnnouncementAudience;
  targetIds:    string[];
  units:        OrgUnitOption[];
  users:        UserOption[];
  onAudienceChange: (v: AnnouncementAudience) => void;
  onTargetIdsChange: (ids: string[]) => void;
  audienceError?: string;
  targetError?:  string;
  /** ANN-005 / Q-30 */
  includeSubunits: boolean;
  onIncludeSubunitsChange: (v: boolean) => void;
  /** D-29: нэгжийн эрхтэй бол false */
  allowAll?: boolean;
}

function MultiSelect({
  options,
  value,
  onChange,
  placeholder,
}: {
  options:     { id: string; label: string }[];
  value:       string[];
  onChange:    (ids: string[]) => void;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);

  const selected = options.filter((o) => value.includes(o.id));

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  return (
    <div className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((o) => !o); } }}
        className="flex min-h-9 w-full cursor-pointer items-center justify-between rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground hover:bg-muted/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
      >
        <span className="flex min-w-0 flex-1 flex-wrap gap-1">
          {selected.length === 0 ? (
            <span className="text-muted-foreground">{placeholder}</span>
          ) : (
            selected.map((o) => (
              <span
                key={o.id}
                className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary"
              >
                {o.label}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); toggle(o.id); }}
                  className="text-primary/70 hover:text-primary"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))
          )}
        </span>
        <ChevronDown className={cn("ml-2 h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </div>

      {open && (
        <div className="absolute z-50 mt-1 max-h-56 w-full overflow-auto rounded-md border border-border bg-card shadow-md">
          {options.length === 0 ? (
            <p className="p-3 text-center text-xs text-muted-foreground">Өгөгдөл байхгүй</p>
          ) : (
            options.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => toggle(o.id)}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted"
              >
                <span
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded border border-input",
                    value.includes(o.id) && "border-primary bg-primary text-primary-foreground",
                  )}
                >
                  {value.includes(o.id) && <Check className="h-3 w-3" />}
                </span>
                <span className="min-w-0 truncate">{o.label}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function AudienceSelector({
  audienceType,
  targetIds,
  units,
  users,
  onAudienceChange,
  onTargetIdsChange,
  audienceError,
  targetError,
  includeSubunits,
  onIncludeSubunitsChange,
  allowAll = true,
}: Props) {
  return (
    <div className="space-y-3">
      {/* Audience type radio */}
      <div className="flex flex-wrap gap-2">
        {ANNOUNCEMENT_AUDIENCE.filter((t) => allowAll || t !== "all").map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => { onAudienceChange(type); onTargetIdsChange([]); }}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              audienceType === type
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground",
            )}
          >
            {ANNOUNCEMENT_AUDIENCE_LABELS[type]}
          </button>
        ))}
      </div>
      {audienceError && <p className="text-xs text-danger-emphasis">{audienceError}</p>}

      {/* Target picker */}
      {audienceType === "units" && (
        <div>
          <MultiSelect
            options={units.map((u) => ({ id: u.id, label: u.name }))}
            value={targetIds}
            onChange={onTargetIdsChange}
            placeholder="Нэгж сонгох..."
          />
          {targetError && <p className="mt-1 text-xs text-danger-emphasis">{targetError}</p>}
          <label className="mt-2 flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={includeSubunits}
              onChange={(e) => onIncludeSubunitsChange(e.target.checked)}
              className="h-4 w-4 rounded border-input accent-primary"
            />
            Дэд нэгжүүдийг оруулах
          </label>
        </div>
      )}

      {audienceType === "users" && (
        <div>
          <MultiSelect
            options={users.map((u) => ({ id: u.id, label: u.label }))}
            value={targetIds}
            onChange={onTargetIdsChange}
            placeholder="Ажилтан сонгох..."
          />
          {targetError && <p className="mt-1 text-xs text-danger-emphasis">{targetError}</p>}
        </div>
      )}
    </div>
  );
}
