"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RefreshCw, Globe, Lock, Ban, Unlock, Trash2, ChevronDown, ChevronRight, Users, CalendarClock } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import {
  regenerateCrossword, publishCrossword, unpublishCrossword, closeCrossword, reopenCrossword, deleteCrossword,
} from "@/server/actions/crossword";
import type { CrosswordDetail } from "@/server/actions/crossword";
import { QUIZ_AUDIENCE_LABELS } from "@/db/schema/quiz";
import { CROSSWORD_STATUS_LABELS } from "@/db/schema/crossword";
import { normalizeCrosswordStatus, CROSSWORD_STATUS_VARIANT } from "@/lib/crossword/status";
import { formatDateTime } from "@/lib/utils/format";
import { CrosswordPreview } from "./CrosswordPreview";

interface Props {
  crossword: CrosswordDetail;
}

export function CrosswordDetailClient({ crossword }: Props) {
  const status = normalizeCrosswordStatus(crossword.status);
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);

  const placed = crossword.placements.filter((p) => p.placed);
  const skipped = crossword.placements.filter((p) => !p.placed);
  const across = placed.filter((p) => p.direction === "across").sort((a, b) => (a.clueNumber ?? 0) - (b.clueNumber ?? 0));
  const down = placed.filter((p) => p.direction === "down").sort((a, b) => (a.clueNumber ?? 0) - (b.clueNumber ?? 0));
  const staleCount = placed.filter((p) => p.isStale).length;

  function handleRegenerate() {
    start(async () => {
      const res = await regenerateCrossword(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`Дахин үүслээ: ${res.data.placedCount} асуулттай сүлжээ болов.`);
      setConfirmRegenerate(false);
      router.refresh();
    });
  }

  function handlePublish() {
    start(async () => {
      const res = crossword.status === "draft" ? await publishCrossword(crossword.id) : await unpublishCrossword(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(crossword.status === "draft" ? "Нийтлэгдлээ." : "Ноорог руу буцлаа.");
      router.refresh();
    });
  }

  function handleDelete() {
    start(async () => {
      const res = await deleteCrossword(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Устгагдлаа.");
      router.push("/crossword/manage");
    });
  }

  function handleClose() {
    start(async () => {
      const res = await closeCrossword(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Хаагдлаа.");
      setConfirmClose(false);
      router.refresh();
    });
  }

  function handleReopen() {
    start(async () => {
      const res = await reopenCrossword(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Дахин нээгдлээ.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={crossword.title}
        description={`${crossword.gridRows} × ${crossword.gridCols}`}
        breadcrumbs={[
          { label: "Үгийн сүлжээ удирдах", href: "/crossword/manage" },
          { label: crossword.title },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge
              variant={CROSSWORD_STATUS_VARIANT[status]}
              label={CROSSWORD_STATUS_LABELS[status]}
              dot
            />
            {crossword.status === "draft" && (
              <button
                onClick={() => setConfirmRegenerate(true)}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Дахин үүсгэх
              </button>
            )}
            {crossword.status !== "closed" && (
              <button
                onClick={handlePublish}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                {crossword.status === "draft" ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                {crossword.status === "draft" ? "Нийтлэх" : "Ноорог руу буцаах"}
              </button>
            )}
            {crossword.status === "published" && (
              <button
                onClick={() => setConfirmClose(true)}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
              >
                <Ban className="h-3.5 w-3.5" />
                Хаах
              </button>
            )}
            {crossword.status === "closed" && (
              <button
                onClick={handleReopen}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                <Unlock className="h-3.5 w-3.5" />
                Дахин нээх
              </button>
            )}
            {crossword.status === "draft" && (
              <button
                onClick={() => setConfirmDelete(true)}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Устгах
              </button>
            )}
          </div>
        }
      />

      <div className="rounded-lg bg-muted/40 border border-border px-4 py-3 text-sm text-foreground">
        Нийт <strong>{crossword.placements.length}</strong> асуултаас <strong>{placed.length}</strong> байрлалаа
        {skipped.length > 0 && <>, <strong>{skipped.length}</strong> алгассан</>}.
      </div>

      <div className="flex items-center gap-2 rounded-lg bg-muted/40 border border-border px-4 py-3 text-sm text-foreground">
        <Users className="h-4 w-4 text-muted-foreground shrink-0" />
        Хамрагдах хүрээ: <strong>{QUIZ_AUDIENCE_LABELS[crossword.audienceType]}</strong>
        <span className="text-muted-foreground">({crossword.targetCount} ажилтан)</span>
      </div>

      {(crossword.availableFrom || crossword.availableTo) && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/40 border border-border px-4 py-3 text-sm text-foreground">
          <CalendarClock className="h-4 w-4 text-muted-foreground shrink-0" />
          Хугацаа: {crossword.availableFrom ? formatDateTime(crossword.availableFrom) : "—"} – {crossword.availableTo ? formatDateTime(crossword.availableTo) : "—"}
        </div>
      )}

      {staleCount > 0 && (
        <div className="rounded-lg bg-warning/10 border border-warning/30 px-4 py-3 text-sm text-warning">
          <strong>{staleCount}</strong> асуултын хариулт үгийн сүлжээ үүссэний дараа өөрчлөгдсөн тул тор дээрх үсэгтэй зөрж болзошгүй.
          Шинэчлэхийн тулд "Дахин үүсгэх" дарна уу.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <CrosswordPreview gridRows={crossword.gridRows} gridCols={crossword.gridCols} placements={crossword.placements} />
        </div>

        <div className="space-y-5">
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Хэвтээ ({across.length})</h3>
            <ul className="space-y-1 text-sm">
              {across.map((p) => (
                <li key={p.questionId} className="flex gap-2">
                  <span className="font-semibold text-muted-foreground shrink-0">{p.clueNumber}.</span>
                  <span className="text-foreground">{p.question}</span>
                  {p.isStale && <span className="text-xs text-warning shrink-0" title="Хариулт өөрчлөгдсөн">⚠</span>}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Босоо ({down.length})</h3>
            <ul className="space-y-1 text-sm">
              {down.map((p) => (
                <li key={p.questionId} className="flex gap-2">
                  <span className="font-semibold text-muted-foreground shrink-0">{p.clueNumber}.</span>
                  <span className="text-foreground">{p.question}</span>
                  {p.isStale && <span className="text-xs text-warning shrink-0" title="Хариулт өөрчлөгдсөн">⚠</span>}
                </li>
              ))}
            </ul>
          </div>

          {skipped.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowSkipped((v) => !v)}
                className="flex w-full items-center gap-1.5 text-xs font-semibold text-warning uppercase tracking-wide mb-2"
              >
                {showSkipped ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                Алгассан ({skipped.length})
              </button>
              {showSkipped && (
                <ul className="space-y-1.5 text-sm">
                  {skipped.map((p) => (
                    <li key={p.questionId} className="rounded-lg bg-warning/10 border border-warning/30 px-3 py-2">
                      <p className="text-foreground">{p.question}</p>
                      <p className="text-xs text-warning mt-0.5">{p.skipReason}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmRegenerate}
        onOpenChange={setConfirmRegenerate}
        title="Дахин үүсгэх үү?"
        description="Одоогийн байрлал устаж, санамсаргүй шинэ байрлал үүснэ."
        confirmLabel="Дахин үүсгэх"
        onConfirm={handleRegenerate}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Устгах уу?"
        description="Энэ үйлдлийг буцааж болохгүй."
        variant="destructive"
        onConfirm={handleDelete}
      />
      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Хаах уу?"
        description="Хаасны дараа ажилтнууд шинээр эхлүүлж чадахгүй болно (эхэлсэн оролдлогыг дуусгах боломжтой хэвээр)."
        confirmLabel="Хаах"
        variant="destructive"
        onConfirm={handleClose}
      />
    </div>
  );
}
