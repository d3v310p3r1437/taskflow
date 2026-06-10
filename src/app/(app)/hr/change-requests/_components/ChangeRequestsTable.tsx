"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle, Loader2, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { approveChangeRequest, rejectChangeRequest } from "@/server/actions/employee-change-requests";
import type { ChangeRequestRow } from "@/server/actions/employee-change-requests";

const FIELD_LABELS: Record<string, string> = {
  phone2:                   "Нэмэлт утас",
  emergencyContactName:     "Яаралтай холбооны нэр",
  emergencyContactRelation: "Яаралтай холбооны хамаарал",
  emergencyContactPhone:    "Яаралтай холбооны утас",
  permanentAddress:         "Байнгын оршин суух хаяг",
  temporaryAddress:         "Одоогийн оршин суух хаяг",
};

function formatVal(v: string | null | undefined): string {
  return v?.trim() ? v.trim() : "—";
}

function FieldDiff({ payload, oldPayload }: { payload: Record<string, string | null>; oldPayload: Record<string, string | null> }) {
  const keys = Object.keys(FIELD_LABELS).filter((k) => k in payload);
  return (
    <div className="space-y-2">
      {keys.map((key) => {
        const oldVal = formatVal(oldPayload[key]);
        const newVal = formatVal(payload[key]);
        const changed = oldVal !== newVal;
        return (
          <div key={key} className="text-sm">
            <p className="text-xs text-muted-foreground mb-0.5">{FIELD_LABELS[key]}</p>
            <div className={cn("flex items-center gap-2 flex-wrap", changed ? "" : "opacity-50")}>
              <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive line-through">
                {oldVal}
              </span>
              <span className="text-muted-foreground text-xs">→</span>
              <span className={cn(
                "rounded px-1.5 py-0.5 text-xs",
                changed
                  ? "bg-green-500/10 text-green-700 dark:text-green-400 font-medium"
                  : "bg-muted text-muted-foreground"
              )}>
                {newVal}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Review Dialog ──────────────────────────────────────────────

interface ReviewDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  mode: "approve" | "reject";
  requestId: string;
  onDone: () => void;
}

function ReviewDialog({ open, onOpenChange, mode, requestId, onDone }: ReviewDialogProps) {
  const [note, setNote] = useState("");
  const [isPending, startTransition] = useTransition();

  const isReject = mode === "reject";

  function handleConfirm() {
    if (isReject && !note.trim()) {
      toast.error("Татгалзах шалтгааныг оруулна уу.");
      return;
    }
    startTransition(async () => {
      const result = isReject
        ? await rejectChangeRequest(requestId, note)
        : await approveChangeRequest(requestId, note || undefined);

      if (result.ok) {
        toast.success(isReject ? "Хүсэлт татгалзагдлаа." : "Хүсэлт батлагдлаа.");
        onOpenChange(false);
        setNote("");
        onDone();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={(v) => { if (!isPending) { onOpenChange(v); if (!v) setNote(""); } }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close disabled={isPending} className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 disabled:pointer-events-none">
            <X className="h-4 w-4" />
          </Dialog.Close>

          <Dialog.Title className="text-base font-semibold text-foreground">
            {isReject ? "Хүсэлт татгалзах" : "Хүсэлт батлах"}
          </Dialog.Title>
          <Dialog.Description className="mt-1.5 text-sm text-muted-foreground">
            {isReject
              ? "Татгалзах шалтгааныг заавал оруулна уу. Ажилтанд мэдэгдэл илгээгдэнэ."
              : "Батлахад ажилтны мэдээлэл шууд шинэчлэгдэнэ. Тайлбар (заавал биш):"}
          </Dialog.Description>

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder={isReject ? "Шалтгаан..." : "Тайлбар (заавал биш)..."}
            className="mt-4 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
          />

          <div className="mt-5 flex justify-end gap-3">
            <Dialog.Close asChild>
              <button
                disabled={isPending}
                className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 transition-colors"
              >
                Цуцлах
              </button>
            </Dialog.Close>
            <button
              onClick={handleConfirm}
              disabled={isPending}
              className={cn(
                "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors",
                isReject
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              )}
            >
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isReject ? "Татгалзах" : "Батлах"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ── Main table ─────────────────────────────────────────────────

interface Props {
  requests: ChangeRequestRow[];
}

export function ChangeRequestsTable({ requests: initial }: Props) {
  const router = useRouter();
  const [dialogState, setDialogState] = useState<{
    open: boolean;
    mode: "approve" | "reject";
    requestId: string;
  }>({ open: false, mode: "approve", requestId: "" });

  function openDialog(mode: "approve" | "reject", requestId: string) {
    setDialogState({ open: true, mode, requestId });
  }

  function onDone() {
    router.refresh();
  }

  if (initial.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-card py-16 text-center">
        <CheckCircle2 className="h-10 w-10 text-muted-foreground/40 mb-3" />
        <p className="text-sm font-medium text-foreground">Хүлээгдэж буй өөрчлөлт байхгүй байна</p>
        <p className="mt-1 text-xs text-muted-foreground">Ажилтнаас шинэ хүсэлт ирэхэд энд харагдана.</p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-4">
        {initial.map((req) => (
          <div
            key={req.id}
            className="rounded-xl border border-border bg-card p-5 shadow-sm"
          >
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-foreground">{req.employeeName}</p>
                <p className="text-xs text-muted-foreground">
                  Илгээсэн: {req.requestedByName} &middot;{" "}
                  {new Date(req.createdAt).toLocaleDateString("mn-MN", {
                    year: "numeric", month: "2-digit", day: "2-digit",
                  })}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => openDialog("reject", req.id)}
                  className="flex items-center gap-1.5 rounded-lg border border-destructive/40 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Татгалзах
                </button>
                <button
                  onClick={() => openDialog("approve", req.id)}
                  className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Батлах
                </button>
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-border bg-muted/30 p-4">
              <FieldDiff payload={req.payload} oldPayload={req.oldPayload} />
            </div>
          </div>
        ))}
      </div>

      <ReviewDialog
        open={dialogState.open}
        onOpenChange={(v) => setDialogState((s) => ({ ...s, open: v }))}
        mode={dialogState.mode}
        requestId={dialogState.requestId}
        onDone={onDone}
      />
    </>
  );
}
