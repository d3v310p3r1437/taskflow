"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { User, CheckCircle2, UserCheck, Clock, AlertCircle, LockKeyhole } from "lucide-react";
import { submitFulfillment } from "@/server/actions/meetings";
import type { AssignmentTarget } from "@/server/actions/meetings";
import {
  MEETING_ASSIGNMENT_TARGET_STATUS_LABELS,
  type MeetingAssignmentTargetStatus,
} from "@/db/schema/meetings";
import { formatDateTime } from "@/lib/utils/format";
import { FulfillmentDialog } from "./FulfillmentDialog";
import { DelegateDialog } from "./DelegateDialog";
import { EvaluateDialog } from "./EvaluateDialog";

const STATUS_CLASSES: Record<MeetingAssignmentTargetStatus, string> = {
  assigned:  "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  submitted: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  approved:  "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400",
  evaluated: "bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400",
};

interface Props {
  target: AssignmentTarget;
  currentUserId: string;
  canEvaluate: boolean;
}

export function TargetRow({ target, currentUserId, canEvaluate }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const isAssignee  = target.assigneeUserId === currentUserId;
  const isDelegated = target.delegatedToUserId === currentUserId;
  const status      = target.status as MeetingAssignmentTargetStatus;
  const statusLabel = MEETING_ASSIGNMENT_TARGET_STATUS_LABELS[status] ?? status;
  const statusClass = STATUS_CLASSES[status] ?? "bg-muted text-muted-foreground";

  const assigneeName = `${target.assigneeLastName} ${target.assigneeFirstName}`;
  const delegateName = target.delegatedToFirstName
    ? `${target.delegatedToLastName} ${target.delegatedToFirstName}`
    : null;

  // Write: normal draft (assigned) OR re-edit slot (evaluated + editAllowed)
  const canWriteDraft  = (isAssignee || isDelegated) && status === "assigned";
  const canReEdit      = (isAssignee || isDelegated) && status === "evaluated" && target.editAllowed;
  const canWriteFulfillment = canWriteDraft || canReEdit;

  const canDelegate     = isAssignee && status === "assigned";
  const canSubmit       = isAssignee && status === "assigned" && !!target.fulfillmentText?.trim();
  const canEvaluateThis = canEvaluate && (status === "submitted" || status === "evaluated");

  // Whether current user (assignee/delegated) is locked from editing
  const isEditLocked = (isAssignee || isDelegated) && status === "evaluated" && !target.editAllowed;

  function handleSubmit() {
    startTransition(async () => {
      const result = await submitFulfillment(target.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Биелэлт амжилттай илгээгдлээ.");
      router.refresh();
    });
  }

  return (
    <div className="rounded-lg border border-border bg-background/50 p-3 space-y-2.5">
      {/* Top row: name + status */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <User className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="text-sm text-foreground font-medium">{assigneeName}</span>
          {target.sourceType === "position" && (
            <span className="text-[10px] text-muted-foreground/60">(тушаалаар)</span>
          )}
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${statusClass}`}>
          {statusLabel}
        </span>
      </div>

      {/* Delegated info */}
      {delegateName && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <UserCheck className="h-3.5 w-3.5" />
          <span>Биелэлт бичих: <span className="text-foreground">{delegateName}</span></span>
        </div>
      )}

      {/* Timestamps */}
      <div className="flex flex-wrap gap-x-4 gap-y-0.5">
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Clock className="h-3 w-3" />
          Хуваарилсан: {formatDateTime(target.createdAt)}
        </span>
        {target.submittedAt && (
          <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Clock className="h-3 w-3" />
            Илгээсэн: {formatDateTime(target.submittedAt)}
          </span>
        )}
        {target.evaluatedAt && (
          <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Clock className="h-3 w-3" />
            Үнэлэгдсэн: {formatDateTime(target.evaluatedAt)}
          </span>
        )}
      </div>

      {/* Fulfillment text */}
      {target.fulfillmentText && (
        <div className="rounded-md bg-muted/40 px-3 py-2 text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed border-l-2 border-primary/30">
          {target.fulfillmentText}
        </div>
      )}

      {/* Score */}
      {target.score !== null && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Оноо:</span>
          <span className={`font-semibold ${
            target.score >= 90 ? "text-green-600 dark:text-green-400"
            : target.score >= 70 ? "text-amber-600 dark:text-amber-400"
            : "text-red-600 dark:text-red-400"
          }`}>
            {target.score}%
          </span>
          {target.evalNote && (
            <span className="text-xs text-muted-foreground">— {target.evalNote}</span>
          )}
        </div>
      )}

      {/* Re-edit availability notice (only shown to writer) */}
      {(isAssignee || isDelegated) && status === "evaluated" && (
        <div className={`flex items-start gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] ${
          target.editAllowed
            ? "bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-300"
            : "bg-muted/50 border border-border text-muted-foreground"
        }`}>
          {target.editAllowed ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          ) : (
            <LockKeyhole className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          )}
          <span>
            {target.editAllowed
              ? "Та энэ биелэлтийг дахин 1 удаа засах боломжтой. Засвал үнэлгээ хүчингүй болно."
              : "Дахин үнэлэгдэх хүртэл засах боломжгүй."}
          </span>
        </div>
      )}

      {/* Action buttons */}
      {(canWriteFulfillment || canDelegate || canSubmit || canEvaluateThis) && (
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border">
          {canWriteFulfillment && (
            <FulfillmentDialog
              targetId={target.id}
              currentText={target.fulfillmentText}
              isReEdit={canReEdit}
            />
          )}
          {canDelegate && (
            <DelegateDialog targetId={target.id} currentDelegateName={delegateName} />
          )}
          {canSubmit && (
            <button
              onClick={handleSubmit}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-md border border-green-300 bg-green-50 px-3 py-1.5 text-xs font-medium text-green-700 hover:bg-green-100 transition-colors disabled:opacity-50 dark:border-green-700 dark:bg-green-950/30 dark:text-green-400 dark:hover:bg-green-950/50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isPending ? "Илгээж байна..." : "Зөвшөөрөх"}
            </button>
          )}
          {canEvaluateThis && (
            <EvaluateDialog
              targetId={target.id}
              currentScore={target.score}
              currentNote={target.evalNote}
              assigneeName={assigneeName}
            />
          )}
        </div>
      )}
    </div>
  );
}
