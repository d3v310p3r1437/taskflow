import { StatusBadge, type StatusVariant } from "@/components/shared";
import {
  PLAN_STATUS_LABELS, PLAN_ITEM_STATUS_LABELS, FULFILLMENT_STATUS_LABELS,
  type PlanStatus, type PlanItemStatus, type FulfillmentStatus,
} from "@/db/schema/plans";

const PLAN_VARIANT: Record<PlanStatus, StatusVariant> = { draft: "neutral", active: "success", closed: "info" };
const ITEM_VARIANT: Record<PlanItemStatus, StatusVariant> = { not_started: "neutral", in_progress: "warning", done: "success" };
const REPORT_VARIANT: Record<FulfillmentStatus, StatusVariant> = { draft: "neutral", submitted: "warning", approved: "success", rejected: "danger" };

export const PlanStatusBadge = ({ status }: { status: PlanStatus }) =>
  <StatusBadge variant={PLAN_VARIANT[status]} label={PLAN_STATUS_LABELS[status]} />;
export const ItemStatusBadge = ({ status }: { status: PlanItemStatus }) =>
  <StatusBadge variant={ITEM_VARIANT[status]} label={PLAN_ITEM_STATUS_LABELS[status]} />;
export const ReportStatusBadge = ({ status }: { status: FulfillmentStatus }) =>
  <StatusBadge variant={REPORT_VARIANT[status]} label={FULFILLMENT_STATUS_LABELS[status]} />;

export function formatTarget(value: number | null, unit: string | null): string | null {
  if (value == null) return null;
  return `${value.toLocaleString("en-US")}${unit ? ` ${unit}` : ""}`;
}

/** Fulfilment % bar (brand primary; over 100 is capped visually). */
export function PctBar({ pct }: { pct: number | null }) {
  if (pct == null) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <span className="text-xs font-medium tabular-nums">{pct}%</span>
    </div>
  );
}
