"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Paperclip, CheckCircle2, XCircle, ChevronLeft, Inbox, ArrowRightLeft } from "lucide-react";
import { RichTextContent } from "@/components/shared/RichTextContent";
import { StatusBadge } from "@/components/shared";
import {
  completeRequest, rejectRequest, acceptRequest, markRequestRead, reassignRequest,
} from "@/server/actions/service-requests";
import type { OrgUserOption } from "@/server/actions/service-requests";
import { AssigneeSelector } from "./AssigneeSelector";
import { formatDateTime } from "@/lib/utils/format";
import { formatShortName } from "@/lib/utils/format-short-name";
import type { RequestDetail as RequestDetailType } from "@/server/actions/service-requests";
import {
  SERVICE_REQUEST_STATUS_LABELS,
  SERVICE_REQUEST_PRIORITY_LABELS,
  type ServiceRequestStatus,
  type ServiceRequestPriority,
} from "@/db/schema/service-requests";

const STATUS_VARIANT: Record<ServiceRequestStatus, "info" | "warning" | "success" | "danger"> = {
  new:         "info",
  in_progress: "warning",
  completed:   "success",
  rejected:    "danger",
};

const PRIORITY_VARIANT: Record<ServiceRequestPriority, "danger" | "neutral" | "info"> = {
  urgent: "danger",
  normal: "neutral",
  low:    "info",
};

function formatBytes(bytes: string): string {
  const n = parseInt(bytes, 10);
  if (isNaN(n)) return bytes;
  if (n < 1024)         return `${n} B`;
  if (n < 1024 * 1024)  return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function PersonChip({
  label, lastName, firstName, avatar,
}: { label: string; lastName: string; firstName: string; avatar: string | null }) {
  const initials = `${lastName.charAt(0)}${firstName.charAt(0)}`.toUpperCase();
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground w-24 shrink-0">{label}</span>
      {avatar ? (
        <img src={avatar} alt={initials} className="h-6 w-6 rounded-full object-cover shrink-0" />
      ) : (
        <div className="h-6 w-6 rounded-full bg-primary/20 flex items-center justify-center text-[10px] font-semibold text-primary shrink-0">
          {initials}
        </div>
      )}
      <span className="text-sm font-medium">{formatShortName(lastName, firstName)}</span>
    </div>
  );
}

interface Props {
  request:       RequestDetailType;
  currentUserId: string;
  /** Q-28: candidates when the viewer holds request:manage and the request is open */
  reassignUsers?: OrgUserOption[];
}

export function RequestDetail({ request, currentUserId, reassignUsers = [] }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [showComplete,    setShowComplete]    = useState(false);
  const [showReject,      setShowReject]      = useState(false);
  const [completionNote,  setCompletionNote]  = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [fieldError,      setFieldError]      = useState<string | null>(null);

  const [showReassign,   setShowReassign]   = useState(false);
  const [reassignTo,     setReassignTo]     = useState("");
  const [reassignReason, setReassignReason] = useState("");

  const isAssignee   = request.assigneeId  === currentUserId;
  const isOpen       = request.status === "in_progress" || request.status === "new";
  const canAct       = isAssignee && isOpen;
  const canAccept    = isAssignee && request.status === "new"; // Q-47
  const canReassign  = request.viewerCanManage && isOpen && reassignUsers.length > 0; // Q-28

  // Q-47 / REQ-003: record "opened" from the client once, never during the server render
  const markedRef = useRef(false);
  useEffect(() => {
    if (markedRef.current || !isAssignee || request.readAt) return;
    markedRef.current = true;
    void markRequestRead(request.id);
  }, [isAssignee, request.id, request.readAt]);

  function handleAccept() {
    startTransition(async () => {
      const result = await acceptRequest(request.id);
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Хүсэлтийг хүлээн авлаа.");
      router.refresh();
    });
  }

  function handleReassign() {
    setFieldError(null);
    if (!reassignTo) { setFieldError("Шинэ хүлээн авагчийг сонгоно уу."); return; }
    if (!reassignReason.trim()) { setFieldError("Шилжүүлэх шалтгаан оруулна уу."); return; }
    startTransition(async () => {
      const result = await reassignRequest(request.id, { assigneeId: reassignTo, reason: reassignReason });
      if (!result.ok) { setFieldError(result.fieldErrors?.assigneeId ?? result.error); return; }
      toast.success("Хүсэлт шилжүүлэгдлээ.");
      setShowReassign(false);
      setReassignTo("");
      setReassignReason("");
      router.refresh();
    });
  }
  const statusKey    = request.status   as ServiceRequestStatus;
  const priorityKey  = request.priority as ServiceRequestPriority;

  function handleComplete() {
    setFieldError(null);
    if (!completionNote.trim()) { setFieldError("Гүйцэтгэлийн тэмдэглэл оруулна уу."); return; }
    startTransition(async () => {
      const result = await completeRequest(request.id, { completionNote });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Хүсэлт гүйцэтгэгдлээ.");
      setShowComplete(false);
      router.refresh();
    });
  }

  function handleReject() {
    setFieldError(null);
    if (!rejectionReason.trim()) { setFieldError("Татгалзах шалтгаан оруулна уу."); return; }
    startTransition(async () => {
      const result = await rejectRequest(request.id, { rejectionReason });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Хүсэлт татгалзагдлаа.");
      setShowReject(false);
      router.refresh();
    });
  }

  const textareaClass = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none";

  return (
    <div className="space-y-6">
      {/* Back */}
      <button
        type="button"
        onClick={() => router.back()}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ChevronLeft className="h-4 w-4" />
        Буцах
      </button>

      {/* Header card */}
      <div className="rounded-xl border border-border bg-card p-6 space-y-4 shadow-sm">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <h1 className="text-xl font-semibold leading-snug">{request.title}</h1>
          <div className="flex items-center gap-2 shrink-0">
            <StatusBadge
              variant={PRIORITY_VARIANT[priorityKey] ?? "neutral"}
              label={SERVICE_REQUEST_PRIORITY_LABELS[priorityKey] ?? request.priority}
            />
            <StatusBadge
              variant={STATUS_VARIANT[statusKey] ?? "neutral"}
              label={SERVICE_REQUEST_STATUS_LABELS[statusKey] ?? request.status}
              dot={request.status === "new"}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <PersonChip
            label="Илгээгч"
            lastName={request.requesterLastName}
            firstName={request.requesterFirstName}
            avatar={request.requesterAvatar}
          />
          <PersonChip
            label="Хүлээн авагч"
            lastName={request.assigneeLastName}
            firstName={request.assigneeFirstName}
            avatar={request.assigneeAvatar}
          />
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground w-24 shrink-0">Илгээсэн</span>
            <span className="text-sm">{formatDateTime(request.createdAt)}</span>
          </div>
          {request.readAt && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-24 shrink-0">Нээсэн</span>
              <span className="text-sm">{formatDateTime(request.readAt)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h2 className="text-sm font-semibold text-muted-foreground mb-4">Агуулга</h2>
        <div className="prose prose-sm dark:prose-invert max-w-none">
          <RichTextContent html={request.body} />
        </div>
      </div>

      {/* Attachments */}
      {request.attachments.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-muted-foreground mb-3">Хавсралт файлууд</h2>
          <ul className="space-y-2">
            {request.attachments.map((a) => (
              <li key={a.id}>
                <a
                  href={`/api/requests/attachments/${a.id}`}
                  className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 hover:bg-muted transition-colors group"
                >
                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="flex-1 min-w-0 text-xs truncate group-hover:text-primary transition-colors">
                    {a.fileName}
                  </span>
                  <span className="text-xs text-muted-foreground shrink-0">{formatBytes(a.fileSize)}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Completion note */}
      {request.status === "completed" && request.completionNote && (
        <div className="rounded-xl border border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950/30 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400 shrink-0" />
            <span className="text-sm font-semibold text-green-700 dark:text-green-300">
              Гүйцэтгэлийн тэмдэглэл
            </span>
            {request.completedAt && (
              <span className="text-xs text-green-600/70 dark:text-green-400/70 ml-auto">
                {formatDateTime(request.completedAt)}
              </span>
            )}
          </div>
          <p className="text-sm text-green-800 dark:text-green-200 whitespace-pre-wrap">{request.completionNote}</p>
        </div>
      )}

      {/* Rejection reason */}
      {request.status === "rejected" && request.rejectionReason && (
        <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <XCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
            <span className="text-sm font-semibold text-red-700 dark:text-red-300">
              Татгалзсан шалтгаан
            </span>
            {request.rejectedAt && (
              <span className="text-xs text-red-600/70 dark:text-red-400/70 ml-auto">
                {formatDateTime(request.rejectedAt)}
              </span>
            )}
          </div>
          <p className="text-sm text-red-800 dark:text-red-200 whitespace-pre-wrap">{request.rejectionReason}</p>
        </div>
      )}

      {/* Assignee / manager actions */}
      {(canAct || canReassign) && (
        <div className="flex flex-wrap gap-3">
          {canAccept && (
            <button
              type="button"
              onClick={handleAccept}
              disabled={pending}
              className="inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-4 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/20 disabled:opacity-50"
            >
              <Inbox className="h-4 w-4" />
              Хүлээн авлаа
            </button>
          )}
          {canAct && (<>
          <button
            type="button"
            onClick={() => { setFieldError(null); setShowComplete(true); }}
            disabled={pending}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            Гүйцэтгэсэн
          </button>
          <button
            type="button"
            onClick={() => { setFieldError(null); setShowReject(true); }}
            disabled={pending}
            className="inline-flex items-center gap-2 rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-2.5 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50"
          >
            <XCircle className="h-4 w-4" />
            Татгалзах
          </button>
          </>)}
          {canReassign && (
            <button
              type="button"
              onClick={() => { setFieldError(null); setShowReassign(true); }}
              disabled={pending}
              className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              <ArrowRightLeft className="h-4 w-4" />
              Хүлээн авагч солих
            </button>
          )}
        </div>
      )}

      {/* Reassign dialog (Q-28) */}
      {showReassign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="reassign-title" className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <h2 id="reassign-title" className="text-base font-semibold">Хүлээн авагч солих</h2>
            <p className="text-sm text-muted-foreground">
              Хүсэлт шинэ хүлээн авагчид “Шинэ” төлөвтэйгээр очно. Илгээгч, хуучин болон шинэ хүлээн авагчид мэдэгдэл очиж, үйлдэл бүртгэгдэнэ.
            </p>
            <AssigneeSelector
              users={reassignUsers.filter((u) => u.id !== request.assigneeId && u.id !== request.requesterId)}
              value={reassignTo}
              onChange={setReassignTo}
              disabled={pending}
            />
            <textarea
              value={reassignReason}
              onChange={(e) => setReassignReason(e.target.value)}
              placeholder="Шилжүүлэх шалтгаан..."
              aria-label="Шилжүүлэх шалтгаан"
              rows={3}
              maxLength={2000}
              className={textareaClass}
              disabled={pending}
            />
            {fieldError && <p className="text-xs text-destructive">{fieldError}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowReassign(false)}
                disabled={pending}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
              >
                Болих
              </button>
              <button
                type="button"
                onClick={handleReassign}
                disabled={pending}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {pending ? "Хадгалж байна..." : "Шилжүүлэх"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Complete dialog */}
      {showComplete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <h2 className="text-base font-semibold">Хүсэлт гүйцэтгэх</h2>
            <p className="text-sm text-muted-foreground">Гүйцэтгэлийн тэмдэглэл бичнэ үү.</p>
            <textarea
              value={completionNote}
              onChange={(e) => setCompletionNote(e.target.value)}
              placeholder="Юу хийснийг тайлбарлана уу..."
              rows={4}
              className={textareaClass}
              disabled={pending}
              autoFocus
            />
            {fieldError && <p className="text-xs text-destructive">{fieldError}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowComplete(false)}
                disabled={pending}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
              >
                Цуцлах
              </button>
              <button
                type="button"
                onClick={handleComplete}
                disabled={pending}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {pending ? "Хадгалж байна..." : "Гүйцэтгэлээ"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject dialog */}
      {showReject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <h2 className="text-base font-semibold">Хүсэлт татгалзах</h2>
            <p className="text-sm text-muted-foreground">Татгалзах шалтгааныг заавал бичнэ үү.</p>
            <textarea
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Яагаад татгалзаж байгаагаа тайлбарлана уу..."
              rows={4}
              className={textareaClass}
              disabled={pending}
              autoFocus
            />
            {fieldError && <p className="text-xs text-destructive">{fieldError}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowReject(false)}
                disabled={pending}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
              >
                Цуцлах
              </button>
              <button
                type="button"
                onClick={handleReject}
                disabled={pending}
                className="inline-flex items-center gap-2 rounded-lg bg-destructive px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {pending ? "Хадгалж байна..." : "Татгалзах"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
