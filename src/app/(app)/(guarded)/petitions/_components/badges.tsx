import { StatusBadge, type StatusVariant } from "@/components/shared";
import { PETITION_STATUS_LABELS, type PetitionStatus } from "@/db/schema/petitions";
import type { DueSignal } from "@/lib/petitions/due-date";

const VARIANT: Record<PetitionStatus, StatusVariant> = {
  new: "info", assigned: "warning", in_progress: "warning", answered: "success", closed: "neutral", rejected: "neutral",
};

export function PetitionBadges({ status, signal }: { status: PetitionStatus; signal: DueSignal }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <StatusBadge variant={VARIANT[status]} label={PETITION_STATUS_LABELS[status]} dot />
      {signal === "overdue" && <StatusBadge variant="danger" label="Хугацаа хэтэрсэн" />}
      {signal === "soon" && <StatusBadge variant="warning" label="Хугацаа дөхсөн" />}
    </span>
  );
}
