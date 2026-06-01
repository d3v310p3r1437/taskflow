"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Loader2,
  Sparkles,
  X,
  AlertCircle,
  CheckCircle2,
  Clock,
  XCircle,
  Star,
  Lock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  upsertFulfillment,
  submitFulfillment,
  approveFulfillment,
  rejectFulfillment,
  reopenFulfillment,
  getSuggestedPercentage,
} from "@/server/actions/fulfillments";
import {
  upsertEvaluation,
  finalizeEvaluation,
  reopenEvaluation,
} from "@/server/actions/evaluations";
import {
  fulfillmentFormSchema,
  type FulfillmentFormValues,
} from "@/lib/validators/fulfillments";
import {
  evaluationFormSchema,
  type EvaluationFormValues,
} from "@/lib/validators/evaluations";
import type { FulfillmentRow } from "@/server/actions/fulfillments";
import type { EvaluationRow } from "@/server/actions/evaluations";
import type { PlanItemRow } from "@/server/actions/plan-items";
import type { Resolver } from "react-hook-form";

// ── Status configs ─────────────────────────────────────────────

const FULFILLMENT_STATUS_CONFIG = {
  draft: {
    label: "Ноорог",
    icon: AlertCircle,
    className: "text-muted-foreground",
  },
  submitted: {
    label: "Илгээгдсэн",
    icon: Clock,
    className: "text-yellow-600 dark:text-yellow-400",
  },
  approved: {
    label: "Баталгаажсан",
    icon: CheckCircle2,
    className: "text-green-600 dark:text-green-400",
  },
  rejected: {
    label: "Татгалзсан",
    icon: XCircle,
    className: "text-destructive",
  },
};

const EVALUATION_STATUS_CONFIG = {
  draft: {
    label: "Ноорог",
    icon: AlertCircle,
    className: "text-muted-foreground",
  },
  final: {
    label: "Дүгнэлт",
    icon: CheckCircle2,
    className: "text-primary",
  },
};

// ── Props ──────────────────────────────────────────────────────

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  planItem: PlanItemRow;
  fulfillment: FulfillmentRow | null;
  evaluation: EvaluationRow | null;
  currentUserId: string;
  canApprove: boolean;
  canEvaluate: boolean;
  canFinalize: boolean;
  planStatus: "draft" | "active" | "closed";
}

// ── Component ─────────────────────────────────────────────────

export function FulfillmentDialog({
  open,
  onOpenChange,
  planItem,
  fulfillment,
  evaluation,
  currentUserId,
  canApprove,
  canEvaluate,
  canFinalize,
  planStatus,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<"fulfillment" | "evaluation">("fulfillment");

  // Fulfillment state
  const [serverError, setServerError] = useState<string | null>(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectionNote, setRejectionNote] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const [suggestSource, setSuggestSource] = useState<"tasks" | "formula" | null>(null);

  // Evaluation state
  const [evalServerError, setEvalServerError] = useState<string | null>(null);

  const isReadOnly =
    fulfillment?.status === "approved" || fulfillment?.status === "submitted";

  const isOwner = planItem.ownerId === currentUserId;
  const canEdit = planStatus === "active" && !isReadOnly;
  const canSubmitAction =
    planStatus === "active" &&
    fulfillment !== null &&
    (fulfillment.status === "draft" || fulfillment.status === "rejected") &&
    (isOwner || canApprove);
  const canApproveAction = canApprove && fulfillment?.status === "submitted";

  // Evaluation: can edit when canEvaluate + status is draft (or no evaluation yet)
  const evalIsFinal = evaluation?.status === "final";
  const canEditEval = canEvaluate && !evalIsFinal;
  const canFinalizeEval = canFinalize && evaluation !== null && evaluation.status === "draft";
  const canReopenEval = canFinalize && evalIsFinal;

  // Fulfillment form
  const form = useForm<FulfillmentFormValues>({
    resolver: zodResolver(fulfillmentFormSchema) as Resolver<FulfillmentFormValues>,
    defaultValues: {
      percentage: fulfillment ? parseFloat(fulfillment.percentage) : 0,
      actualValue:
        fulfillment?.actualValue ? parseFloat(fulfillment.actualValue) : null,
      note: fulfillment?.note ?? "",
    },
  });

  // Evaluation form
  const evalForm = useForm<EvaluationFormValues>({
    resolver: zodResolver(evaluationFormSchema) as Resolver<EvaluationFormValues>,
    defaultValues: {
      score: evaluation ? parseFloat(evaluation.score) : 0,
      maxScore: evaluation ? parseFloat(evaluation.maxScore) : 10,
      comment: evaluation?.comment ?? "",
    },
  });

  const { errors } = form.formState;
  const { errors: evalErrors } = evalForm.formState;

  // Watch eval form to show live percentage
  const watchScore = evalForm.watch("score") ?? 0;
  const watchMaxScore = evalForm.watch("maxScore") ?? 10;
  const liveEvalPct =
    watchMaxScore > 0
      ? Math.min(100, Math.round((Number(watchScore) / Number(watchMaxScore)) * 100 * 10) / 10)
      : 0;

  // ── Fulfillment handlers ─────────────────────────────────────

  async function handleSuggest() {
    setSuggesting(true);
    setSuggestSource(null);
    setServerError(null);
    try {
      const actualVal = form.getValues("actualValue");
      const targetVal = planItem.targetValue
        ? parseFloat(planItem.targetValue)
        : null;

      if (targetVal && targetVal > 0 && actualVal && actualVal > 0) {
        const pct =
          Math.min(100, Math.round((actualVal / targetVal) * 100 * 10) / 10);
        form.setValue("percentage", pct, { shouldValidate: true });
        setSuggestSource("formula");
        return;
      }

      const result = await getSuggestedPercentage(planItem.id);
      if (result.suggested !== null) {
        form.setValue("percentage", result.suggested, { shouldValidate: true });
        setSuggestSource(result.source);
      } else {
        setServerError("Санал болгох утга тооцоолж чадсангүй. Гараар оруулна уу.");
      }
    } finally {
      setSuggesting(false);
    }
  }

  function handleSave(data: FulfillmentFormValues) {
    setServerError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("percentage", String(data.percentage));
      if (data.actualValue !== null && data.actualValue !== undefined)
        fd.set("actualValue", String(data.actualValue));
      if (data.note) fd.set("note", data.note);

      const result = await upsertFulfillment(planItem.id, fd);
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [f, msg] of Object.entries(result.fieldErrors)) {
            form.setError(f as keyof FulfillmentFormValues, { message: msg });
          }
        }
        setServerError(result.error);
        return;
      }
      router.refresh();
      onOpenChange(false);
    });
  }

  function handleSubmitFulfillment() {
    if (!fulfillment) return;
    setServerError(null);
    startTransition(async () => {
      const result = await submitFulfillment(fulfillment.id);
      if (!result.ok) { setServerError(result.error); return; }
      router.refresh();
      onOpenChange(false);
    });
  }

  function handleApprove() {
    if (!fulfillment) return;
    setServerError(null);
    startTransition(async () => {
      const result = await approveFulfillment(fulfillment.id);
      if (!result.ok) { setServerError(result.error); return; }
      router.refresh();
      onOpenChange(false);
    });
  }

  function handleReject() {
    if (!fulfillment || !rejectionNote.trim()) return;
    setServerError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", fulfillment.id);
      fd.set("rejectionNote", rejectionNote);
      const result = await rejectFulfillment(fd);
      if (!result.ok) { setServerError(result.error); return; }
      router.refresh();
      setRejectMode(false);
      onOpenChange(false);
    });
  }

  function handleReopen() {
    if (!fulfillment) return;
    setServerError(null);
    startTransition(async () => {
      const result = await reopenFulfillment(fulfillment.id);
      if (!result.ok) { setServerError(result.error); return; }
      router.refresh();
    });
  }

  // ── Evaluation handlers ──────────────────────────────────────

  function handleSaveEval(data: EvaluationFormValues) {
    setEvalServerError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("score", String(data.score));
      fd.set("maxScore", String(data.maxScore));
      if (data.comment) fd.set("comment", data.comment);

      const result = await upsertEvaluation("plan_item", planItem.id, fd);
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [f, msg] of Object.entries(result.fieldErrors)) {
            evalForm.setError(f as keyof EvaluationFormValues, { message: msg });
          }
        }
        setEvalServerError(result.error);
        return;
      }
      router.refresh();
    });
  }

  function handleFinalizeEval() {
    if (!evaluation) return;
    setEvalServerError(null);
    startTransition(async () => {
      const result = await finalizeEvaluation(evaluation.id);
      if (!result.ok) { setEvalServerError(result.error); return; }
      router.refresh();
    });
  }

  function handleReopenEval() {
    if (!evaluation) return;
    setEvalServerError(null);
    startTransition(async () => {
      const result = await reopenEvaluation(evaluation.id);
      if (!result.ok) { setEvalServerError(result.error); return; }
      router.refresh();
    });
  }

  const fStatusInfo = fulfillment ? FULFILLMENT_STATUS_CONFIG[fulfillment.status] : null;
  const eStatusInfo = evaluation ? EVALUATION_STATUS_CONFIG[evaluation.status] : null;

  // Fulfillment percentage for context display in evaluation tab
  const fulfillmentPct = fulfillment
    ? parseFloat(fulfillment.percentage).toFixed(1)
    : null;

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !isPending && onOpenChange(v)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-6 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close
            disabled={isPending}
            className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"
          >
            <X className="h-4 w-4" />
            <span className="sr-only">Хаах</span>
          </Dialog.Close>

          <Dialog.Title className="text-base font-semibold text-foreground pr-6 leading-snug">
            {planItem.title}
          </Dialog.Title>
          {(planItem.baseline || planItem.targetDescription) && (
            <div className="mt-2 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground space-y-0.5">
              {planItem.baseline && (
                <p><span className="font-medium text-foreground">Суурь:</span> {planItem.baseline}</p>
              )}
              {planItem.targetDescription && (
                <p><span className="font-medium text-foreground">Зорилт:</span> {planItem.targetDescription}</p>
              )}
            </div>
          )}

          {/* Tab switcher */}
          <div className="mt-4 flex gap-1 rounded-lg bg-muted p-1">
            <button
              type="button"
              onClick={() => setActiveTab("fulfillment")}
              className={cn(
                "flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                activeTab === "fulfillment"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Биелэлт
              {fulfillment && (
                <span className="ml-1.5 text-xs opacity-70">
                  {parseFloat(fulfillment.percentage).toFixed(0)}%
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("evaluation")}
              className={cn(
                "flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                activeTab === "evaluation"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Үнэлгээ
              {evaluation && (
                <span className="ml-1.5 text-xs opacity-70">
                  {parseFloat(evaluation.score).toFixed(0)}/{parseFloat(evaluation.maxScore).toFixed(0)}
                </span>
              )}
            </button>
          </div>

          {/* ── FULFILLMENT TAB ─────────────────────────────── */}
          {activeTab === "fulfillment" && (
            <div className="mt-4 space-y-4">
              {/* Status badge */}
              {fStatusInfo && (
                <div className={cn("flex items-center gap-2 text-sm font-medium", fStatusInfo.className)}>
                  <fStatusInfo.icon className="h-4 w-4" />
                  {fStatusInfo.label}
                  {fulfillment?.approvedAt && fulfillment.status === "approved" && (
                    <span className="ml-auto text-xs font-normal text-muted-foreground">
                      {new Date(fulfillment.approvedAt).toLocaleDateString("mn-MN")}
                      {fulfillment.approverName ? ` · ${fulfillment.approverName}` : ""}
                    </span>
                  )}
                </div>
              )}

              {/* Rejection note */}
              {fulfillment?.status === "rejected" && fulfillment.rejectionNote && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  <span className="font-medium">Татгалзсан шалтгаан: </span>
                  {fulfillment.rejectionNote}
                </div>
              )}

              {/* Edit form */}
              {canEdit && (
                <form
                  onSubmit={form.handleSubmit(handleSave)}
                  className="space-y-3"
                  id="fulfillment-form"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-medium text-foreground">
                        Биелэлтийн хувь (%)
                      </label>
                      <button
                        type="button"
                        onClick={handleSuggest}
                        disabled={suggesting || isPending}
                        className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
                      >
                        {suggesting ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        Санал болгох
                      </button>
                    </div>
                    {suggestSource && (
                      <p className="text-xs text-muted-foreground">
                        {suggestSource === "formula"
                          ? "Зорилтын тоон утгаас тооцоолсон"
                          : "Холбоотой даалгаврын явцын дунджаас авсан"}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={100}
                        {...form.register("percentage")}
                        className={cn(
                          "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring",
                          errors.percentage && "border-destructive focus:ring-destructive"
                        )}
                        placeholder="0"
                      />
                      <span className="shrink-0 text-sm text-muted-foreground">%</span>
                    </div>
                    {errors.percentage && (
                      <p className="text-xs text-destructive">{errors.percentage.message}</p>
                    )}
                  </div>

                  {planItem.targetValue && (
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-foreground">
                        Гүйцэтгэсэн утга
                        {planItem.unitOfMeasure && (
                          <span className="ml-1 text-muted-foreground">
                            ({planItem.unitOfMeasure})
                          </span>
                        )}
                      </label>
                      <p className="text-xs text-muted-foreground">
                        Зорилтот: {parseFloat(planItem.targetValue).toLocaleString("mn-MN")}
                        {planItem.unitOfMeasure ? ` ${planItem.unitOfMeasure}` : ""}
                      </p>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        {...form.register("actualValue")}
                        className={cn(
                          "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring",
                          errors.actualValue && "border-destructive focus:ring-destructive"
                        )}
                        placeholder="0"
                      />
                      {errors.actualValue && (
                        <p className="text-xs text-destructive">
                          {String(errors.actualValue.message)}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-sm font-medium text-foreground">Тайлбар</label>
                    <textarea
                      rows={3}
                      {...form.register("note")}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                      placeholder="Биелэлтийн дэлгэрэнгүй тайлбар..."
                    />
                  </div>
                </form>
              )}

              {/* View-only display */}
              {fulfillment && !canEdit && (
                <div className="rounded-md bg-muted px-3 py-2.5 space-y-1 text-sm">
                  <div>
                    <span className="text-muted-foreground">Биелэлт: </span>
                    <span className="font-semibold text-foreground">
                      {parseFloat(fulfillment.percentage).toFixed(1)}%
                    </span>
                    {fulfillment.actualValue && planItem.targetValue && (
                      <span className="ml-2 text-muted-foreground text-xs">
                        ({parseFloat(fulfillment.actualValue).toLocaleString("mn-MN")} /{" "}
                        {parseFloat(planItem.targetValue).toLocaleString("mn-MN")}
                        {planItem.unitOfMeasure ? ` ${planItem.unitOfMeasure}` : ""})
                      </span>
                    )}
                  </div>
                  {fulfillment.note && (
                    <p className="text-muted-foreground text-xs">{fulfillment.note}</p>
                  )}
                </div>
              )}

              {/* Reject form */}
              {rejectMode && (
                <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-3">
                  <label className="text-sm font-medium text-destructive">
                    Татгалзах шалтгаан <span>*</span>
                  </label>
                  <textarea
                    rows={2}
                    value={rejectionNote}
                    onChange={(e) => setRejectionNote(e.target.value)}
                    className="w-full rounded-md border border-destructive/50 bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-destructive resize-none"
                    placeholder="Татгалзах шалтгааныг оруулна уу..."
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleReject}
                      disabled={!rejectionNote.trim() || isPending}
                      className="inline-flex items-center gap-1.5 rounded-md bg-destructive px-3 py-1.5 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
                    >
                      {isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                      Татгалзах
                    </button>
                    <button
                      type="button"
                      onClick={() => { setRejectMode(false); setRejectionNote(""); }}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted"
                    >
                      Болих
                    </button>
                  </div>
                </div>
              )}

              {serverError && (
                <p className="text-sm text-destructive">{serverError}</p>
              )}

              {/* Fulfillment footer */}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                <div className="flex gap-2">
                  {fulfillment?.status === "rejected" && (isOwner || canApprove) && (
                    <button
                      type="button"
                      onClick={handleReopen}
                      disabled={isPending}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      {isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                      Дахин засах
                    </button>
                  )}
                  {canApproveAction && !rejectMode && (
                    <>
                      <button
                        type="button"
                        onClick={handleApprove}
                        disabled={isPending}
                        className="inline-flex items-center gap-1.5 rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
                      >
                        {isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                        Батлах
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectMode(true)}
                        disabled={isPending}
                        className="inline-flex items-center gap-1.5 rounded-md border border-destructive px-3 py-1.5 text-sm font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
                      >
                        Татгалзах
                      </button>
                    </>
                  )}
                </div>

                <div className="flex gap-2 ml-auto">
                  <Dialog.Close asChild>
                    <button
                      disabled={isPending}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Хаах
                    </button>
                  </Dialog.Close>
                  {canEdit && (
                    <button
                      type="submit"
                      form="fulfillment-form"
                      disabled={isPending}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      {isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                      Хадгалах
                    </button>
                  )}
                  {canSubmitAction && (
                    <button
                      type="button"
                      onClick={handleSubmitFulfillment}
                      disabled={isPending}
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                    >
                      {isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                      Илгээх
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── EVALUATION TAB ──────────────────────────────── */}
          {activeTab === "evaluation" && (
            <div className="mt-4 space-y-4">
              {/* Fulfillment context banner */}
              {fulfillmentPct !== null && (
                <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm">
                  <span className="text-muted-foreground">Биелэлт:</span>
                  <span className="font-semibold text-foreground">{fulfillmentPct}%</span>
                  {fulfillment?.status === "approved" && (
                    <span className="ml-auto inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
                      <CheckCircle2 className="h-3 w-3" />
                      Баталгаажсан
                    </span>
                  )}
                  <span className="ml-auto text-xs text-muted-foreground italic">
                    Энэ мэдээлэл зөвхөн лавлагаа болно
                  </span>
                </div>
              )}
              {fulfillmentPct === null && (
                <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                  Биелэлт бүртгэгдээгүй байна — үнэлгээг биелэлтээс үл хамааран өгч болно.
                </div>
              )}

              {/* Evaluation status */}
              {eStatusInfo && (
                <div className={cn("flex items-center gap-2 text-sm font-medium", eStatusInfo.className)}>
                  <eStatusInfo.icon className="h-4 w-4" />
                  {eStatusInfo.label}
                  {evalIsFinal && (
                    <Lock className="h-3.5 w-3.5 ml-1 opacity-60" />
                  )}
                  {evaluation?.evaluatedAt && (
                    <span className="ml-auto text-xs font-normal text-muted-foreground">
                      {new Date(evaluation.evaluatedAt).toLocaleDateString("mn-MN")}
                    </span>
                  )}
                </div>
              )}

              {/* Evaluation edit form */}
              {canEditEval && (
                <form
                  onSubmit={evalForm.handleSubmit(handleSaveEval)}
                  className="space-y-3"
                  id="evaluation-form"
                >
                  {/* Score + MaxScore row */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-foreground">Оноо</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        {...evalForm.register("score")}
                        className={cn(
                          "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring",
                          evalErrors.score && "border-destructive focus:ring-destructive"
                        )}
                        placeholder="0"
                      />
                      {evalErrors.score && (
                        <p className="text-xs text-destructive">{evalErrors.score.message}</p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-foreground">Хамгийн их оноо</label>
                      <input
                        type="number"
                        step="1"
                        min={1}
                        {...evalForm.register("maxScore")}
                        className={cn(
                          "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring",
                          evalErrors.maxScore && "border-destructive focus:ring-destructive"
                        )}
                        placeholder="10"
                      />
                      {evalErrors.maxScore && (
                        <p className="text-xs text-destructive">{evalErrors.maxScore.message}</p>
                      )}
                    </div>
                  </div>

                  {/* Live percentage display */}
                  <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2">
                    <span className="text-sm text-muted-foreground">Онооны хувь:</span>
                    <span className="text-sm font-semibold text-foreground">
                      {liveEvalPct.toFixed(1)}%
                    </span>
                  </div>

                  {/* Comment */}
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-foreground">Дүгнэлтийн тайлбар</label>
                    <textarea
                      rows={3}
                      {...evalForm.register("comment")}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                      placeholder="Үнэлэгчийн тайлбар, шалтгаан..."
                    />
                  </div>
                </form>
              )}

              {/* View-only evaluation display */}
              {evaluation && !canEditEval && (
                <div className="rounded-md bg-muted px-3 py-2.5 space-y-1.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Оноо:</span>
                    <span className="font-semibold text-foreground">
                      {parseFloat(evaluation.score).toFixed(1)} / {parseFloat(evaluation.maxScore).toFixed(0)}
                      <span className="ml-2 text-muted-foreground text-xs">
                        ({parseFloat(evaluation.scorePercentage).toFixed(1)}%)
                      </span>
                    </span>
                  </div>
                  {evaluation.comment && (
                    <p className="text-muted-foreground text-xs">{evaluation.comment}</p>
                  )}
                </div>
              )}

              {/* No evaluation yet and no permission */}
              {!evaluation && !canEvaluate && (
                <div className="rounded-md bg-muted/50 px-3 py-3 text-sm text-muted-foreground text-center">
                  Үнэлгээ өгөх эрх байхгүй байна.
                </div>
              )}

              {evalServerError && (
                <p className="text-sm text-destructive">{evalServerError}</p>
              )}

              {/* Evaluation footer */}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                <div className="flex gap-2">
                  {canReopenEval && (
                    <button
                      type="button"
                      onClick={handleReopenEval}
                      disabled={isPending}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      {isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                      Дахин засах
                    </button>
                  )}
                </div>

                <div className="flex gap-2 ml-auto">
                  <Dialog.Close asChild>
                    <button
                      disabled={isPending}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Хаах
                    </button>
                  </Dialog.Close>

                  {canEditEval && (
                    <button
                      type="submit"
                      form="evaluation-form"
                      disabled={isPending}
                      className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      {isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                      Хадгалах
                    </button>
                  )}

                  {canFinalizeEval && (
                    <button
                      type="button"
                      onClick={handleFinalizeEval}
                      disabled={isPending}
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                    >
                      {isPending ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Star className="h-3.5 w-3.5" />
                      )}
                      Дүгнэлт болгох
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
