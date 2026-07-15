"use client";

import { useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { QUIZ_AUDIENCE_TYPE, QUIZ_AUDIENCE_LABELS, type QuizAudienceType } from "@/db/schema/quiz";
import type { QuizTargetOption } from "@/server/actions/quiz";

interface Props {
  audienceType:    QuizAudienceType;
  targetIds:       string[];
  units:           QuizTargetOption[];
  positions:       QuizTargetOption[];
  users:           QuizTargetOption[];
  onAudienceChange: (v: QuizAudienceType) => void;
  onTargetIdsChange: (ids: string[]) => void;
  error?: string;
}

function MultiSelect({
  options,
  value,
  onChange,
  placeholder,
}: {
  options:     QuizTargetOption[];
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
        className="flex min-h-9 w-full cursor-pointer items-center justify-between rounded-md border border-input bg-background px-3 py-1.5 text-sm hover:bg-muted/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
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
                <span className={cn(
                  "flex h-4 w-4 shrink-0 items-center justify-center rounded border border-input",
                  value.includes(o.id) && "border-primary bg-primary text-primary-foreground",
                )}>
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

export function QuizAudienceSelector({
  audienceType, targetIds, units, positions, users,
  onAudienceChange, onTargetIdsChange, error,
}: Props) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {QUIZ_AUDIENCE_TYPE.map((type) => (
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
            {QUIZ_AUDIENCE_LABELS[type]}
          </button>
        ))}
      </div>

      {audienceType === "units" && (
        <MultiSelect
          options={units}
          value={targetIds}
          onChange={onTargetIdsChange}
          placeholder="Нэгж сонгох..."
        />
      )}
      {audienceType === "positions" && (
        <MultiSelect
          options={positions}
          value={targetIds}
          onChange={onTargetIdsChange}
          placeholder="Албан тушаал сонгох..."
        />
      )}
      {audienceType === "users" && (
        <MultiSelect
          options={users}
          value={targetIds}
          onChange={onTargetIdsChange}
          placeholder="Ажилтан сонгох..."
        />
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
