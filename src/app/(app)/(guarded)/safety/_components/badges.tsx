import { StatusBadge, type StatusVariant } from "@/components/shared";
import {
  HSE_ACTION_STATUS_LABELS, HSE_REPORT_STATUS_LABELS, HSE_SEVERITY_LABELS, type HseActionStatus, type HseReportStatus, type HseSeverity,
} from "@/db/schema/safety";

const SEVERITY: Record<HseSeverity, StatusVariant> = { low: "neutral", medium: "info", high: "warning", critical: "danger" };
const REPORT: Record<HseReportStatus, StatusVariant> = { new: "info", investigating: "warning", action_required: "warning", closed: "success", rejected: "neutral" };
const ACTION: Record<HseActionStatus, StatusVariant> = { open: "info", done: "warning", returned: "danger", verified: "success", cancelled: "neutral" };

/** Needs a "risk level" label next to it: the bare word says nothing. */
export const SeverityBadge = ({ severity }: { severity: HseSeverity }) => <StatusBadge variant={SEVERITY[severity]} label={HSE_SEVERITY_LABELS[severity]} />;
export const ReportStatusBadge = ({ status }: { status: HseReportStatus }) => <StatusBadge variant={REPORT[status]} label={HSE_REPORT_STATUS_LABELS[status]} dot />;
export function ActionBadges({ status, overdue }: { status: HseActionStatus; overdue: boolean }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <StatusBadge variant={ACTION[status]} label={HSE_ACTION_STATUS_LABELS[status]} dot />
      {overdue && <StatusBadge variant="danger" label="Хугацаа хэтэрсэн" />}
    </span>
  );
}
