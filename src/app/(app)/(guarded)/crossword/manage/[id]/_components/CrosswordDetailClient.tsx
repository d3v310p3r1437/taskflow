"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RefreshCw, Globe, Lock, Ban, Unlock, Trash2, ChevronDown, ChevronRight, Users, CalendarClock, PlayCircle } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import {
  regenerateCrossword, publishCrossword, unpublishCrossword, closeCrossword, reopenCrossword, deleteCrossword,
  startCrosswordPlay,
} from "@/server/actions/crossword";
import type { CrosswordDetail } from "@/server/actions/crossword";
import { QUIZ_AUDIENCE_LABELS } from "@/db/schema/quiz";
import { CROSSWORD_STATUS_LABELS } from "@/db/schema/crossword";
import { normalizeCrosswordStatus, CROSSWORD_STATUS_VARIANT } from "@/lib/crossword/status";
import { computeCrosswordPhase } from "@/lib/crossword/phase";
import { formatDateTime } from "@/lib/utils/format";
import { CrosswordPreview } from "./CrosswordPreview";

interface Props {
  crossword: CrosswordDetail;
}

export function CrosswordDetailClient({ crossword }: Props) {
  const status = normalizeCrosswordStatus(crossword.status);
  const phase = computeCrosswordPhase(crossword.status, crossword.registrationOpensAt, crossword.registrationClosesAt);
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmStartPlay, setConfirmStartPlay] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);

  const placed = crossword.placements.filter((p) => p.placed);
  const skipped = crossword.placements.filter((p) => !p.placed);
  const across = placed.filter((p) => p.direction === "across").sort((a, b) => (a.clueNumber ?? 0) - (b.clueNumber ?? 0));
  const down = placed.filter((p) => p.direction === "down").sort((a, b) => (a.clueNumber ?? 0) - (b.clueNumber ?? 0));
  const staleCount = placed.filter((p) => p.isStale).length;

  // ConfirmDialog "await onConfirm()"-оор бодит хүсэлт дуустал хүлээж, дараа нь
  // ӨӨРӨӨ хаагддаг (loading spinner-тэй) — startTransition-ий start(...) нь Promise
  // буцаадаггүй тул ЭНД ашиглавал dialog хүсэлт дуусахаас өмнө шууд хаагдана
  // ("юу ч болоогүй мэт" харагдах шалтгаан байсан). Тиймээс ConfirmDialog-оор
  // дуудагдах handler-ууд шууд async байх ёстой, start()-оор ороож болохгүй.
  async function handleRegenerate() {
    try {
      const res = await regenerateCrossword(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`Дахин үүслээ: ${res.data.placedCount} асуулттай сүлжээ болов.`);
      router.refresh();
    } catch (err) {
      // Сервер дээр action амжилттай гүйцэтгэгдсэн ч (жишээ: өөр товчны router.refresh()
      // явж байх зуур энэ хүсэлт цуцлагдах, эсвэл dev hot-reload үед action reference
      // хуучрах зэрэг ТЭЭВРИЙН зөрчлөөр) энд throw хийж болно — ConfirmDialog-д catch
      // байхгүй тул мессежгүйгээр алга болохоос сэргийлж энд заавал барина.
      console.error("handleRegenerate error:", err);
      toast.error("Холболтын алдаа гарлаа. Хуудсыг дахин ачаалж шалгана уу.");
    }
  }

  function handlePublish() {
    start(async () => {
      try {
        const res = crossword.status === "draft" ? await publishCrossword(crossword.id) : await unpublishCrossword(crossword.id);
        if (!res.ok) { toast.error(res.error); return; }
        toast.success(crossword.status === "draft" ? "Нийтлэгдлээ." : "Ноорог руу буцлаа.");
        router.refresh();
      } catch (err) {
        console.error("handlePublish error:", err);
        toast.error("Холболтын алдаа гарлаа. Хуудсыг дахин ачаалж шалгана уу.");
      }
    });
  }

  async function handleDelete() {
    try {
      const res = await deleteCrossword(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Устгагдлаа.");
      router.push("/crossword/manage");
    } catch (err) {
      console.error("handleDelete error:", err);
      toast.error("Холболтын алдаа гарлаа. Хуудсыг дахин ачаалж шалгана уу.");
    }
  }

  async function handleClose() {
    try {
      const res = await closeCrossword(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      const { autoFinishedCount, skippedCount } = res.data;
      const parts: string[] = ["Хаагдлаа."];
      if (autoFinishedCount > 0) parts.push(`${autoFinishedCount} хэрэглэгчийн явц автоматаар дуусгагдлаа.`);
      if (skippedCount > 0) parts.push(`${skippedCount} оролдлого хадгалсан хариултгүй тул дуусгагдаагүй (тухайн хэрэглэгч өөрөө илгээх боломжтой хэвээр).`);
      toast.success(parts.join(" "));
      router.refresh();
    } catch (err) {
      console.error("handleClose error:", err);
      toast.error("Холболтын алдаа гарлаа. Хуудсыг дахин ачаалж шалгана уу.");
    }
  }

  async function handleStartPlay() {
    try {
      const res = await startCrosswordPlay(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Тоглолт эхэллээ.");
      router.refresh();
    } catch (err) {
      console.error("handleStartPlay error:", err);
      toast.error("Холболтын алдаа гарлаа. Хуудсыг дахин ачаалж шалгана уу.");
    }
  }

  function handleReopen() {
    start(async () => {
      try {
        const res = await reopenCrossword(crossword.id);
        if (!res.ok) { toast.error(res.error); return; }
        toast.success("Дахин нээгдлээ.");
        router.refresh();
      } catch (err) {
        console.error("handleReopen error:", err);
        toast.error("Холболтын алдаа гарлаа. Хуудсыг дахин ачаалж шалгана уу.");
      }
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
          <div className="flex flex-wrap items-center gap-2">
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
            {crossword.status === "published" && phase === "registration" && (
              <button
                onClick={() => setConfirmStartPlay(true)}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                <PlayCircle className="h-3.5 w-3.5" />
                Тоглолт эхлүүлэх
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

      {(crossword.registrationOpensAt || crossword.registrationClosesAt) && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/40 border border-border px-4 py-3 text-sm text-foreground">
          <CalendarClock className="h-4 w-4 text-muted-foreground shrink-0" />
          Бүртгэлийн хугацаа: {crossword.registrationOpensAt ? formatDateTime(crossword.registrationOpensAt) : "—"} – {crossword.registrationClosesAt ? formatDateTime(crossword.registrationClosesAt) : "—"}
          {phase === "playing" ? (
            <StatusBadge variant="success" label="Тоглолт эхэлсэн" dot />
          ) : phase !== "draft" && (
            <StatusBadge variant="info" label="Бүртгэл явагдаж байна" dot />
          )}
        </div>
      )}

      <div className="rounded-lg bg-muted/40 border border-border px-4 py-3 text-sm text-foreground">
        <button
          type="button"
          onClick={() => setShowParticipants((v) => !v)}
          disabled={crossword.participantCount === 0}
          className="flex items-center gap-2 disabled:cursor-default"
        >
          <Users className="h-4 w-4 text-muted-foreground shrink-0" />
          Нэгдсэн: <strong>{crossword.participantCount}</strong> ажилтан
          {crossword.participantCount > 0 && (
            showParticipants ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />
          )}
        </button>
        {showParticipants && crossword.participantCount > 0 && (
          <p className="mt-2 text-muted-foreground">{crossword.participants.map((p) => p.name).join(", ")}</p>
        )}
      </div>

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
        open={confirmStartPlay}
        onOpenChange={setConfirmStartPlay}
        title="Тоглолт эхлүүлэх үү?"
        description="Бүртгэл яг одоо хаагдаж, зөвхөн нэгдсэн ажилтнууд тоглож эхэлнэ. Нэгдээгүй ажилтнууд цаашид нэгдэх боломжгүй болно."
        confirmLabel="Эхлүүлэх"
        onConfirm={handleStartPlay}
      />
      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Хаах уу?"
        description="Хаасны дараа ажилтнууд шинээр эхлүүлж чадахгүй. Одоо тоглож байгаа ажилтнуудаас хариулт хадгалсан оролдлогууд автоматаар дуусгагдаж, хамгийн сүүлд хадгалагдсан хариултаар оноо тогтоно (буцаагдахгүй) — огт хадгалаагүй оролдлого дуусгагдахгүй, тухайн хэрэглэгч өөрөө илгээх боломжтой хэвээр үлдэнэ."
        confirmLabel="Хаах"
        variant="destructive"
        onConfirm={handleClose}
      />
    </div>
  );
}
