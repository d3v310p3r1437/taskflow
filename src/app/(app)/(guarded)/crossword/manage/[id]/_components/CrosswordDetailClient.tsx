"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RefreshCw, Globe, Lock, Trash2, ChevronDown, ChevronRight, Users } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { regenerateCrossword, publishCrossword, unpublishCrossword, deleteCrossword } from "@/server/actions/crossword";
import type { CrosswordDetail } from "@/server/actions/crossword";
import { QUIZ_AUDIENCE_LABELS } from "@/db/schema/quiz";
import { CrosswordPreview } from "./CrosswordPreview";

interface Props {
  crossword: CrosswordDetail;
}

export function CrosswordDetailClient({ crossword }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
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

  return (
    <div className="space-y-6">
      <PageHeader
        title={crossword.title}
        description={`${crossword.gridRows} × ${crossword.gridCols} тор`}
        breadcrumbs={[
          { label: "Тор удирдах", href: "/crossword/manage" },
          { label: crossword.title },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge
              variant={crossword.status === "published" ? "success" : "neutral"}
              label={crossword.status === "published" ? "Нийтлэгдсэн" : "Ноорог"}
              dot
            />
            <button
              onClick={() => setConfirmRegenerate(true)}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Дахин үүсгэх
            </button>
            <button
              onClick={handlePublish}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
            >
              {crossword.status === "draft" ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              {crossword.status === "draft" ? "Нийтлэх" : "Ноорог руу буцаах"}
            </button>
            <button
              onClick={() => setConfirmDelete(true)}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Устгах
            </button>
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

      {staleCount > 0 && (
        <div className="rounded-lg bg-warning/10 border border-warning/30 px-4 py-3 text-sm text-warning">
          <strong>{staleCount}</strong> асуултын хариулт тор үүссэний дараа өөрчлөгдсөн тул тор дээрх үсэгтэй зөрж болзошгүй.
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
    </div>
  );
}
