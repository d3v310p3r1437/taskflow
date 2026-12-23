import { StatusBadge, type StatusVariant } from "@/components/shared";
import { TRIP_STATUS_LABELS, type TripStatus } from "@/db/schema/trips";

const VARIANT: Record<TripStatus, StatusVariant> = {
  pending: "warning", approved: "success", rejected: "danger", cancelled: "neutral", reported: "info",
};

export function TripStatusBadge({ status, overdue }: { status: TripStatus; overdue?: boolean }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <StatusBadge variant={VARIANT[status]} label={TRIP_STATUS_LABELS[status]} dot />
      {overdue && <StatusBadge variant="danger" label="Тайлан дутуу" />}
    </span>
  );
}
