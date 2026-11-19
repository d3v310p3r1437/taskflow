"use client";

import { Building2, Users, UserRound } from "lucide-react";
import { StatusBadge, type StatusVariant } from "@/components/shared";
import {
  OKR_LEVEL_LABELS, OKR_OBJECTIVE_STATUS_LABELS, OKR_KR_UNIT_LABELS,
  type OkrLevel, type OkrObjectiveStatus, type OkrKrUnit,
} from "@/db/schema/okr";

// ── Ахицын progress bar ────────────────────────────────────────
function progressColor(p: number | null): string {
  if (p == null) return "bg-muted-foreground";
  if (p >= 70) return "bg-success";
  if (p >= 40) return "bg-warning";
  return "bg-danger";
}

export function ProgressBar({ value, className }: { value: number | null; className?: string }) {
  const pct = value ?? 0;
  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full transition-all ${progressColor(value)}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums text-foreground">
          {value == null ? "—" : `${value}%`}
        </span>
      </div>
    </div>
  );
}

// ── Түвшний тэмдэг ─────────────────────────────────────────────
export const LEVEL_ICON: Record<OkrLevel, React.ElementType> = {
  org:  Building2,
  unit: Users,
  user: UserRound,
};

export function LevelIcon({ level, className }: { level: OkrLevel; className?: string }) {
  const Icon = LEVEL_ICON[level];
  return <Icon className={className} aria-label={OKR_LEVEL_LABELS[level]} />;
}

// ── Төлөвийн badge ─────────────────────────────────────────────
const STATUS_VARIANT: Record<OkrObjectiveStatus, StatusVariant> = {
  active:    "info",
  achieved:  "success",
  cancelled: "neutral",
};

export function ObjectiveStatusBadge({ status }: { status: OkrObjectiveStatus }) {
  return <StatusBadge variant={STATUS_VARIANT[status]} label={OKR_OBJECTIVE_STATUS_LABELS[status]} />;
}

// ── KR утга форматлах ──────────────────────────────────────────
export function formatKrValue(value: number, unit: OkrKrUnit): string {
  switch (unit) {
    case "percent":  return `${value}%`;
    case "currency": return `${value.toLocaleString("mn-MN")}₮`;
    case "binary":   return value > 0 ? "Тийм" : "Үгүй";
    default:         return value.toLocaleString("mn-MN");
  }
}

export const KR_UNIT_LABELS = OKR_KR_UNIT_LABELS;
