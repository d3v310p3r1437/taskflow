"use client";

import { useState, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Paperclip, Play, Send, RotateCcw, CheckCircle, XCircle, CalendarPlus, ThumbsUp, ThumbsDown } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  startTask,
  submitTask,
  returnTask,
  closeTask,
  cancelTask,
  uploadSubmissionFile,
  requestExtension,
  reviewExtensionRequest,
} from "@/server/actions/tasks";
import type { TaskDetail, ExtensionRequest } from "@/server/actions/tasks";

interface Props {
  task: TaskDetail;
  currentUserId: string;
  extensionRequest: ExtensionRequest | null;
}

// ── Star picker ──────────────────────────────────────────────

function StarPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  const [hover, setHover] = useState(0);
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          onMouseEnter={() => setHover(n)}
          onMouseLeave={() => setHover(0)}
          onClick={() => onChange(n)}
          className={cn(
            "text-3xl leading-none transition-colors focus:outline-none",
            n <= (hover || value)
              ? "text-yellow-400"
              : "text-muted-foreground/25 hover:text-yellow-300"
          )}
          aria-label={`${n} од`}
        >
          ★
        </button>
      ))}
    </div>
  );
}

// ── Main component ───────────────────────────────────────────

export function TaskActions({ task, currentUserId, extensionRequest }: Props) {
  const router = useRouter();
  const [, startTransitionFn] = useTransition();

  const isAssignee = task.assignedTo === currentUserId;
  const isAssigner = task.assignedBy === currentUserId;

  // Submit dialog state
  const [submitOpen, setSubmitOpen]     = useState(false);
  const [submitNote, setSubmitNote]     = useState("");
  const [submitFile, setSubmitFile]     = useState<File | null>(null);
  const [submitting,  setSubmitting]    = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Return dialog state
  const [returnOpen, setReturnOpen]     = useState(false);
  const [returnNote, setReturnNote]     = useState("");
  const [returning,   setReturning]     = useState(false);

  // Close dialog state
  const [closeOpen,  setCloseOpen]      = useState(false);
  const [starRating, setStarRating]     = useState(0);
  const [closeNote,  setCloseNote]      = useState("");
  const [closing,    setClosing]        = useState(false);

  // Cancel dialog state
  const [cancelOpen, setCancelOpen]     = useState(false);
  const [cancelling, setCancelling]     = useState(false);

  // Extension request dialog state (assignee)
  const [extOpen,     setExtOpen]       = useState(false);
  const [extDate,     setExtDate]       = useState("");
  const [extReason,   setExtReason]     = useState("");
  const [extLoading,  setExtLoading]    = useState(false);

  // Extension review dialog state (assigner — reject only needs note)
  const [rejectOpen,   setRejectOpen]   = useState(false);
  const [rejectNote,   setRejectNote]   = useState("");
  const [reviewing,    setReviewing]    = useState(false);

  // ── Handlers ────────────────────────────────────────────────

  async function handleStart() {
    startTransitionFn(async () => {
      const result = await startTask(task.id);
      if (result.ok) {
        toast.success("Ажил эхэллээ.");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  async function handleSubmit() {
    if (!submitNote.trim()) {
      toast.error("Биелэлтийн тайлбар заавал шаардлагатай.");
      return;
    }
    setSubmitting(true);
    try {
      let attachmentUrl: string | undefined;

      if (submitFile) {
        const fd = new FormData();
        fd.append("file", submitFile);
        const uploadResult = await uploadSubmissionFile(fd);
        if (!uploadResult.ok) {
          toast.error(uploadResult.error);
          return;
        }
        attachmentUrl = uploadResult.data.url;
      }

      const result = await submitTask({ taskId: task.id, note: submitNote, attachmentUrl });
      if (result.ok) {
        toast.success("Биелэлт амжилттай илгээгдлээ.");
        setSubmitOpen(false);
        setSubmitNote("");
        setSubmitFile(null);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReturn() {
    if (!returnNote.trim()) {
      toast.error("Буцаалтын тайлбар заавал шаардлагатай.");
      return;
    }
    setReturning(true);
    try {
      const result = await returnTask({ taskId: task.id, note: returnNote });
      if (result.ok) {
        toast.success("Даалгавар буцаагдлаа.");
        setReturnOpen(false);
        setReturnNote("");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setReturning(false);
    }
  }

  async function handleClose() {
    if (!starRating) {
      toast.error("Одны үнэлгээ заавал сонгоно уу.");
      return;
    }
    setClosing(true);
    try {
      const result = await closeTask({ taskId: task.id, starRating, note: closeNote || undefined });
      if (result.ok) {
        toast.success(`Даалгавар ${"★".repeat(starRating)} үнэлгээтэйгээр хаагдлаа.`);
        setCloseOpen(false);
        setStarRating(0);
        setCloseNote("");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setClosing(false);
    }
  }

  async function handleCancel() {
    setCancelling(true);
    try {
      const result = await cancelTask({ taskId: task.id });
      if (result.ok) {
        toast.success("Даалгавар цуцлагдлаа.");
        setCancelOpen(false);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setCancelling(false);
    }
  }

  async function handleRequestExtension() {
    if (!extDate) { toast.error("Шинэ хугацаа сонгоно уу."); return; }
    if (!extReason.trim()) { toast.error("Шалтгаан заавал шаардлагатай."); return; }
    setExtLoading(true);
    try {
      const result = await requestExtension({ taskId: task.id, newDueDate: extDate, reason: extReason });
      if (result.ok) {
        toast.success("Хугацаа сунгалтын хүсэлт илгээгдлээ.");
        setExtOpen(false);
        setExtDate("");
        setExtReason("");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setExtLoading(false);
    }
  }

  async function handleApproveExtension() {
    if (!extensionRequest) return;
    setReviewing(true);
    try {
      const result = await reviewExtensionRequest({ requestId: extensionRequest.id, action: "approved" });
      if (result.ok) {
        toast.success("Хугацаа сунгалт зөвшөөрөгдлөө.");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setReviewing(false);
    }
  }

  async function handleRejectExtension() {
    if (!rejectNote.trim()) { toast.error("Татгалзсан шалтгаан заавал шаардлагатай."); return; }
    if (!extensionRequest) return;
    setReviewing(true);
    try {
      const result = await reviewExtensionRequest({ requestId: extensionRequest.id, action: "rejected", reviewNote: rejectNote });
      if (result.ok) {
        toast.success("Хугацаа сунгалт татгалзагдлаа.");
        setRejectOpen(false);
        setRejectNote("");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setReviewing(false);
    }
  }

  // ── Determine which buttons to show ─────────────────────────

  const showStart   = isAssignee && task.status === "new";
  const showSubmit  = isAssignee && ["new", "in_progress", "returned"].includes(task.status);
  const showReturn  = isAssigner && task.status === "submitted";
  const showClose   = isAssigner && task.status === "submitted";
  const showCancel  = isAssigner && ["new", "in_progress"].includes(task.status);

  const hasPendingExtension = extensionRequest?.status === "pending";
  const showExtRequest = isAssignee &&
    ["new", "in_progress", "returned"].includes(task.status) &&
    !hasPendingExtension;
  const showExtReview = isAssigner && hasPendingExtension;

  const hasActions = showStart || showSubmit || showReturn || showClose || showCancel || showExtRequest || showExtReview;
  if (!hasActions) return null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {showStart && (
          <Button variant="outline" size="sm" onClick={handleStart}>
            <Play className="h-4 w-4 mr-1.5" />
            Эхлэх
          </Button>
        )}

        {showSubmit && (
          <Button size="sm" onClick={() => setSubmitOpen(true)}>
            <Send className="h-4 w-4 mr-1.5" />
            Биелэлт илгээх
          </Button>
        )}

        {showReturn && (
          <Button variant="outline" size="sm" onClick={() => setReturnOpen(true)}>
            <RotateCcw className="h-4 w-4 mr-1.5" />
            Буцаах
          </Button>
        )}

        {showClose && (
          <Button size="sm" onClick={() => setCloseOpen(true)}>
            <CheckCircle className="h-4 w-4 mr-1.5" />
            Хаах
          </Button>
        )}

        {showCancel && (
          <Button variant="destructive" size="sm" onClick={() => setCancelOpen(true)}>
            <XCircle className="h-4 w-4 mr-1.5" />
            Цуцлах
          </Button>
        )}

        {showExtRequest && (
          <Button variant="outline" size="sm" onClick={() => setExtOpen(true)}>
            <CalendarPlus className="h-4 w-4 mr-1.5" />
            Хугацаа сунгах
          </Button>
        )}

        {showExtReview && (
          <>
            <Button size="sm" onClick={handleApproveExtension} disabled={reviewing}>
              <ThumbsUp className="h-4 w-4 mr-1.5" />
              {reviewing ? "..." : "Зөвшөөрөх"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setRejectOpen(true)} disabled={reviewing}>
              <ThumbsDown className="h-4 w-4 mr-1.5" />
              Татгалзах
            </Button>
          </>
        )}
      </div>

      {/* ── Submit dialog ──────────────────────────────────── */}
      <Dialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Биелэлт илгээх</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">
                Биелэлтийн тайлбар <span className="text-destructive">*</span>
              </label>
              <Textarea
                value={submitNote}
                onChange={(e) => setSubmitNote(e.target.value)}
                placeholder="Хийсэн ажлын дэлгэрэнгүй тайлбар..."
                rows={5}
                disabled={submitting}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted-foreground">
                Хавсралт файл (заавал биш)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx"
                  onChange={(e) => setSubmitFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                  disabled={submitting}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={submitting}
                >
                  <Paperclip className="h-4 w-4 mr-1.5" />
                  Файл сонгох
                </Button>
                {submitFile && (
                  <span className="text-sm text-muted-foreground truncate max-w-[200px]">
                    {submitFile.name}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                PDF, зураг (JPG/PNG/WebP), Word, Excel — хамгийн ихдээ 5MB
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSubmitOpen(false)} disabled={submitting}>
              Болих
            </Button>
            <Button onClick={handleSubmit} disabled={submitting}>
              {submitting ? "Илгээж байна..." : "Илгээх"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Return dialog ──────────────────────────────────── */}
      <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Биелэлт буцаах</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5 py-2">
            <label className="text-sm font-medium">
              Буцаалтын шалтгаан <span className="text-destructive">*</span>
            </label>
            <Textarea
              value={returnNote}
              onChange={(e) => setReturnNote(e.target.value)}
              placeholder="Юуг засварлах, нэмэх шаардлагатайг тодорхойлно уу..."
              rows={4}
              disabled={returning}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReturnOpen(false)} disabled={returning}>
              Болих
            </Button>
            <Button variant="destructive" onClick={handleReturn} disabled={returning}>
              {returning ? "Буцааж байна..." : "Буцаах"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Close dialog ───────────────────────────────────── */}
      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Даалгавар хаах</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Үнэлгээ (1–5 од) <span className="text-destructive">*</span>
              </label>
              <StarPicker value={starRating} onChange={setStarRating} />
              {starRating > 0 && (
                <p className="text-sm text-muted-foreground">
                  {["", "Маш муу", "Муу", "Дундаж", "Сайн", "Маш сайн"][starRating]}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-muted-foreground">
                Тайлбар (заавал биш)
              </label>
              <Textarea
                value={closeNote}
                onChange={(e) => setCloseNote(e.target.value)}
                placeholder="Нэмэлт тайлбар..."
                rows={3}
                disabled={closing}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCloseOpen(false)} disabled={closing}>
              Болих
            </Button>
            <Button onClick={handleClose} disabled={closing || !starRating}>
              {closing ? "Хаж байна..." : "Хаах"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Cancel dialog ──────────────────────────────────── */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Даалгавар цуцлах уу?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            Энэ үйлдлийг буцааж болохгүй. Авагчид мэдэгдэл илгээгдэнэ.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)} disabled={cancelling}>
              Болих
            </Button>
            <Button variant="destructive" onClick={handleCancel} disabled={cancelling}>
              {cancelling ? "Цуцалж байна..." : "Цуцлах"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Extension request dialog (assignee) ────────────── */}
      <Dialog open={extOpen} onOpenChange={setExtOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Хугацаа сунгах хүсэлт</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">
                Шинэ хугацаа <span className="text-destructive">*</span>
              </label>
              <input
                type="datetime-local"
                value={extDate}
                onChange={(e) => setExtDate(e.target.value)}
                min={new Date(Date.now() + 60_000).toISOString().slice(0, 16)}
                disabled={extLoading}
                className={cn(
                  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2",
                  "text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2",
                  "focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                )}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">
                Шалтгаан <span className="text-destructive">*</span>
              </label>
              <Textarea
                value={extReason}
                onChange={(e) => setExtReason(e.target.value)}
                placeholder="Яагаад хугацаа сунгах шаардлагатай байгааг тайлбарлана уу..."
                rows={4}
                disabled={extLoading}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExtOpen(false)} disabled={extLoading}>
              Болих
            </Button>
            <Button onClick={handleRequestExtension} disabled={extLoading}>
              {extLoading ? "Илгээж байна..." : "Хүсэлт илгээх"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Extension reject dialog (assigner) ─────────────── */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Хүсэлт татгалзах</DialogTitle>
          </DialogHeader>
          {extensionRequest && (
            <div className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground space-y-1">
              <p>
                <span className="font-medium">Шинэ хугацаа:</span>{" "}
                {new Intl.DateTimeFormat("mn-MN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(extensionRequest.newDueDate))}
              </p>
              <p className="text-xs">{extensionRequest.reason}</p>
            </div>
          )}
          <div className="space-y-1.5 py-1">
            <label className="text-sm font-medium">
              Татгалзсан шалтгаан <span className="text-destructive">*</span>
            </label>
            <Textarea
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Яагаад татгалзаж байгааг тайлбарлана уу..."
              rows={3}
              disabled={reviewing}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectOpen(false)} disabled={reviewing}>
              Болих
            </Button>
            <Button variant="destructive" onClick={handleRejectExtension} disabled={reviewing}>
              {reviewing ? "..." : "Татгалзах"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
