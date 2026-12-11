"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  RefreshCw, Globe, Lock, Trash2, ChevronDown, ChevronRight, Users, CalendarClock, PlayCircle, Ban, Unlock,
  Eye, EyeOff, UserMinus,
} from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import {
  regeneratePuzzle, publishPuzzle, unpublishPuzzle, deletePuzzle,
  startWordSearchPlay, closeWordSearch, reopenWordSearch, removeParticipant,
} from "@/server/actions/wordsearch";
import type { PuzzleDetail } from "@/server/actions/wordsearch";
import { WORDSEARCH_STATUS_LABELS, WORDSEARCH_LANGUAGE_LABELS, WORDSEARCH_MODE_LABELS } from "@/db/schema/wordsearch";
import { QUIZ_AUDIENCE_LABELS } from "@/db/schema/quiz";
import { WORDSEARCH_STATUS_VARIANT } from "@/lib/wordsearch/status";
import { computeWordSearchPhase } from "@/lib/wordsearch/phase";
import { formatDateTime } from "@/lib/utils/format";
import { WordSearchPreview } from "./WordSearchPreview";
import { PuzzleLiveProgress } from "./PuzzleLiveProgress";
import type { WordSearchLiveLeaderboardRow } from "@/lib/wordsearch/live-leaderboard";
import type { WordSearchWordProgress } from "@/lib/wordsearch/word-progress";

interface Props {
  puzzle: PuzzleDetail;
}

export function PuzzleDetailClient({ puzzle }: Props) {
  const phase = computeWordSearchPhase(puzzle.status, puzzle.registrationOpensAt, puzzle.registrationClosesAt);
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmStartPlay, setConfirmStartPlay] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);
  // Админ ч гэсэн тоглогч байж болох тул хариултыг (тор дэх тэмдэглэгээ + байрласан үгийн
  // жагсаалт) АНХ НУУСАН — шаардлагатай үед л нүдний айкон дарж харна.
  const [revealed, setRevealed] = useState(false);
  // Server-ээс ирсэн эхний утгаас эхэлж, SSE-ээр (нэгдэх/хасах) real-time шинэчлэгдэнэ.
  const [participants, setParticipants] = useState(puzzle.participants);
  const [removeTarget, setRemoveTarget] = useState<{ userId: string; name: string } | null>(null);
  // RM-13: the same stream carries the live leaderboard + per-word progress (sent on connect too)
  const [liveRows, setLiveRows] = useState<WordSearchLiveLeaderboardRow[]>([]);
  const [wordProgress, setWordProgress] = useState<WordSearchWordProgress | null>(null);

  // "draft" фазад оролцогч байх боломжгүй (нийтлэгдээгүй) тул холболт нээх шаардлагагүй.
  useEffect(() => {
    if (phase === "draft") return;
    const es = new EventSource(`/api/wordsearch/${puzzle.id}/stream`);
    es.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type === "participant_joined") {
          setParticipants((prev) => (
            prev.some((p) => p.userId === payload.userId) ? prev : [...prev, { userId: payload.userId, name: payload.name }]
          ));
        } else if (payload.type === "participant_removed") {
          setParticipants((prev) => prev.filter((p) => p.userId !== payload.userId));
        } else if (payload.type === "leaderboard" && Array.isArray(payload.rows)) {
          setLiveRows(payload.rows);
        } else if (payload.type === "word_progress" && payload.counts && typeof payload.counts === "object") {
          setWordProgress({
            participantCount: typeof payload.participantCount === "number" ? payload.participantCount : 0,
            counts: payload.counts,
          });
        }
      } catch { /* keepalive comment */ }
    };
    es.onerror = () => console.debug("wordsearch puzzle detail stream алдаа/тасарлаа");
    return () => es.close();
  }, [puzzle.id, phase]);

  async function handleRemoveParticipant() {
    if (!removeTarget) return;
    const res = await removeParticipant(puzzle.id, removeTarget.userId);
    if (!res.ok) { toast.error(res.error); return; }
    setParticipants((prev) => prev.filter((p) => p.userId !== removeTarget.userId));
    toast.success("Оролцогч хасагдлаа.");
  }

  const placed = puzzle.placements.filter((p) => p.placed).sort((a, b) => a.word.localeCompare(b.word));
  const skipped = puzzle.placements.filter((p) => !p.placed);
  const staleCount = placed.filter((p) => p.isStale).length;
  // Live progress once play can have started (playing / closed), or as soon as anyone has a row
  const showLive = phase === "playing" || puzzle.status === "closed" || liveRows.length > 0;

  // ConfirmDialog "await onConfirm()"-оор бодит хүсэлт дуустал хүлээж, дараа нь ӨӨРӨӨ
  // хаагддаг (loading spinner-тэй) — start()-ийн Promise буцаадаггүй тул handler-ууд
  // шууд async байх ёстой, start()-оор ороож болохгүй (crossword-ийн адил зарчим).
  async function handleRegenerate() {
    try {
      const res = await regeneratePuzzle(puzzle.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`Дахин үүслээ: ${res.data.placedCount}/${res.data.totalWords} үг багтлаа.`);
      router.refresh();
    } catch (err) {
      console.error("handleRegenerate error:", err);
      toast.error("Холболтын алдаа гарлаа. Хуудсыг дахин ачаалж шалгана уу.");
    }
  }

  function handlePublish() {
    start(async () => {
      try {
        const res = puzzle.status === "draft" ? await publishPuzzle(puzzle.id) : await unpublishPuzzle(puzzle.id);
        if (!res.ok) { toast.error(res.error); return; }
        toast.success(puzzle.status === "draft" ? "Нийтлэгдлээ." : "Ноорог руу буцлаа.");
        router.refresh();
      } catch (err) {
        console.error("handlePublish error:", err);
        toast.error("Холболтын алдаа гарлаа. Хуудсыг дахин ачаалж шалгана уу.");
      }
    });
  }

  async function handleDelete() {
    try {
      const res = await deletePuzzle(puzzle.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Устгагдлаа.");
      router.push("/wordsearch/manage");
    } catch (err) {
      console.error("handleDelete error:", err);
      toast.error("Холболтын алдаа гарлаа. Хуудсыг дахин ачаалж шалгана уу.");
    }
  }

  async function handleClose() {
    try {
      const res = await closeWordSearch(puzzle.id);
      if (!res.ok) { toast.error(res.error); return; }
      const { autoFinishedCount } = res.data;
      toast.success(autoFinishedCount > 0 ? `Хаагдлаа. ${autoFinishedCount} хэрэглэгчийн явц автоматаар дуусгагдлаа.` : "Хаагдлаа.");
      router.refresh();
    } catch (err) {
      console.error("handleClose error:", err);
      toast.error("Холболтын алдаа гарлаа. Хуудсыг дахин ачаалж шалгана уу.");
    }
  }

  async function handleStartPlay() {
    try {
      const res = await startWordSearchPlay(puzzle.id);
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
        const res = await reopenWordSearch(puzzle.id);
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
        title={puzzle.title}
        description={`${puzzle.gridRows} × ${puzzle.gridCols} — ${WORDSEARCH_LANGUAGE_LABELS[puzzle.language]}`}
        breadcrumbs={[
          { label: "Үг олдог удирдах", href: "/wordsearch/manage" },
          { label: puzzle.title },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge variant={puzzle.mode === "race" ? "warning" : "neutral"} label={WORDSEARCH_MODE_LABELS[puzzle.mode]} />
            <StatusBadge
              variant={WORDSEARCH_STATUS_VARIANT[puzzle.status]}
              label={WORDSEARCH_STATUS_LABELS[puzzle.status]}
              dot
            />
            {puzzle.status === "draft" && (
              <button
                onClick={() => setConfirmRegenerate(true)}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Дахин үүсгэх
              </button>
            )}
            {puzzle.status !== "closed" && (
              <button
                onClick={handlePublish}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                {puzzle.status === "draft" ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                {puzzle.status === "draft" ? "Нийтлэх" : "Ноорог руу буцаах"}
              </button>
            )}
            {puzzle.status === "published" && phase === "registration" && (
              <button
                onClick={() => setConfirmStartPlay(true)}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                <PlayCircle className="h-3.5 w-3.5" />
                Тоглолт эхлүүлэх
              </button>
            )}
            {puzzle.status === "published" && (
              <button
                onClick={() => setConfirmClose(true)}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-danger-emphasis hover:bg-destructive/10 transition-colors disabled:opacity-50"
              >
                <Ban className="h-3.5 w-3.5" />
                Хаах
              </button>
            )}
            {puzzle.status === "closed" && (
              <button
                onClick={handleReopen}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                <Unlock className="h-3.5 w-3.5" />
                Дахин нээх
              </button>
            )}
            {puzzle.status === "draft" && (
              <button
                onClick={() => setConfirmDelete(true)}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-danger-emphasis hover:bg-destructive/10 transition-colors disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Устгах
              </button>
            )}
          </div>
        }
      />

      <div className="rounded-lg bg-muted/40 border border-border px-4 py-3 text-sm text-foreground">
        Нийт <strong>{puzzle.placements.length}</strong> үгээс <strong>{placed.length}</strong> байрлалаа
        {skipped.length > 0 && <>, <strong>{skipped.length}</strong> алгассан</>}.
      </div>

      {(puzzle.registrationOpensAt || puzzle.registrationClosesAt) && (
        <div className="flex items-center gap-2 rounded-lg bg-muted/40 border border-border px-4 py-3 text-sm text-foreground">
          <CalendarClock className="h-4 w-4 text-muted-foreground shrink-0" />
          Бүртгэлийн хугацаа: {puzzle.registrationOpensAt ? formatDateTime(puzzle.registrationOpensAt) : "—"} – {puzzle.registrationClosesAt ? formatDateTime(puzzle.registrationClosesAt) : "—"}
          {/* "closed"/"draft" фазад энд ямар ч badge харуулахгүй — дээрх ерөнхий төлөвийн
              badge (Хаагдсан/Ноорог) аль хэдийн ойлгомжтой, "Бүртгэл явагдаж байна" гэж
              давхар (буруу) харуулахаас сэргийлнэ. */}
          {phase === "playing" && <StatusBadge variant="success" label="Тоглолт эхэлсэн" dot />}
          {phase === "registration_not_started" && <StatusBadge variant="neutral" label="Бүртгэл эхлээгүй" />}
          {phase === "registration" && <StatusBadge variant="info" label="Бүртгэл явагдаж байна" dot />}
        </div>
      )}

      <div className="flex items-center gap-2 rounded-lg bg-muted/40 border border-border px-4 py-3 text-sm text-foreground">
        <Users className="h-4 w-4 text-muted-foreground shrink-0" />
        Хамрагдах хүрээ: <strong>{QUIZ_AUDIENCE_LABELS[puzzle.audienceType]}</strong>
        <span className="text-muted-foreground">({puzzle.targetCount} ажилтан)</span>
      </div>

      <div className="rounded-lg bg-muted/40 border border-border px-4 py-3 text-sm text-foreground">
        <button
          type="button"
          onClick={() => setShowParticipants((v) => !v)}
          disabled={participants.length === 0}
          className="flex items-center gap-2 disabled:cursor-default"
        >
          <Users className="h-4 w-4 text-muted-foreground shrink-0" />
          Нэгдсэн: <strong>{participants.length}</strong> ажилтан
          {participants.length > 0 && (
            showParticipants ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />
          )}
        </button>
        {showParticipants && participants.length > 0 && (
          <ul className="mt-2 space-y-1">
            {participants.map((p) => (
              <li key={p.userId} className="flex items-center justify-between gap-2 text-muted-foreground">
                <span>{p.name}</span>
                {phase === "registration" && (
                  <button
                    type="button"
                    onClick={() => setRemoveTarget(p)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-danger-emphasis hover:bg-destructive/10 transition-colors shrink-0"
                  >
                    <UserMinus className="h-3 w-3" />
                    Хасах
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {showLive && (
        <PuzzleLiveProgress
          puzzleId={puzzle.id}
          rows={liveRows}
          progress={wordProgress}
          words={placed.map((p) => ({ placementId: p.placementId, word: p.word }))}
        />
      )}

      {staleCount > 0 && (
        <div className="rounded-lg bg-warning/10 border border-warning/30 px-4 py-3 text-sm text-warning">
          <strong>{staleCount}</strong> үг сангийн бичлэг тор үүссэний дараа өөрчлөгдсөн тул торон дээрх үсэгтэй зөрж болзошгүй.
          Шинэчлэхийн тулд "Дахин үүсгэх" дарна уу.
        </div>
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Тор ба хариултууд</h2>
        <button
          type="button"
          onClick={() => setRevealed((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
        >
          {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {revealed ? "Нуух" : "Харах"}
        </button>
      </div>

      {!revealed ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 px-4 py-10 text-sm text-muted-foreground">
          <EyeOff className="h-5 w-5" />
          Хариулт нуугдсан байна — та ч гэсэн тоглогч байж болох тул анхандаа харагдахгүй.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <WordSearchPreview
              gridRows={puzzle.gridRows}
              gridCols={puzzle.gridCols}
              gridLetters={puzzle.gridLetters}
              placements={puzzle.placements}
            />
          </div>

          <div className="space-y-5">
            <div>
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Байрласан үг ({placed.length})</h3>
              <ul className="space-y-1 text-sm">
                {placed.map((p) => (
                  <li key={p.wordId} className="flex items-center gap-2">
                    <span className="text-foreground">{p.word}</span>
                    {p.category && <span className="text-xs text-muted-foreground">({p.category})</span>}
                    {p.isStale && <span className="text-xs text-warning shrink-0" title="Сангийн бичлэг өөрчлөгдсөн">⚠</span>}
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
                      <li key={p.wordId} className="rounded-lg bg-warning/10 border border-warning/30 px-3 py-2">
                        <p className="text-foreground">{p.word}</p>
                        <p className="text-xs text-warning mt-0.5">{p.skipReason}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmRegenerate}
        onOpenChange={setConfirmRegenerate}
        title="Дахин үүсгэх үү?"
        description="Одоогийн байрлал устаж, санамсаргүй шинэ байрлал үүснэ (ижил үгийн жагсаалтаар)."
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
        description="Хаасны дараа ажилтнууд шинээр эхлүүлж чадахгүй. Одоо тоглож байгаа ажилтнуудын явц (одоо хүртэл олсон үгээр) автоматаар дуусгагдаж, оноо тогтоно (буцаагдахгүй)."
        confirmLabel="Хаах"
        variant="destructive"
        onConfirm={handleClose}
      />
      <ConfirmDialog
        open={removeTarget !== null}
        onOpenChange={(open) => { if (!open) setRemoveTarget(null); }}
        title="Оролцогчийг хасах уу?"
        description={`"${removeTarget?.name ?? ""}" бүртгэлээс хасагдана. Дараа дахин "Нэгдэх" дарж болно.`}
        confirmLabel="Хасах"
        variant="destructive"
        onConfirm={handleRemoveParticipant}
      />
    </div>
  );
}
