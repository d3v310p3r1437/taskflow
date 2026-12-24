import { StatusBadge, type StatusVariant } from "@/components/shared";
import { POLICY_STATUS_LABELS, type PolicyStatus } from "@/db/schema/policies";
import { ACK_STATUS_LABELS, type AckStatus } from "@/lib/policies/ack-state";

const POLICY: Record<PolicyStatus, StatusVariant> = { draft: "neutral", active: "success", archived: "neutral" };
const ACK: Record<AckStatus, StatusVariant> = { acked: "success", pending: "warning", overdue: "danger", on_leave: "info", not_required: "neutral" };

export const PolicyStatusBadge = ({ status }: { status: PolicyStatus }) => <StatusBadge variant={POLICY[status]} label={POLICY_STATUS_LABELS[status]} dot />;
export const AckBadge = ({ status }: { status: AckStatus }) => <StatusBadge variant={ACK[status]} label={ACK_STATUS_LABELS[status]} dot />;
