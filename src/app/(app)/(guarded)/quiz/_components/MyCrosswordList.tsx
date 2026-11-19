"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Puzzle, Type, Trophy, PlayCircle, Hourglass, CalendarClock, Users, UserCheck } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { startCrosswordAttempt, joinCrossword } from "@/server/actions/crossword-play";
import type { MyCrosswordItem } from "@/server/actions/crossword-play";
import { formatDateTime } from "@/lib/utils/format";

interface Props {
  crosswords: MyCrosswordItem[];
}

function statusBadge(c: MyCrosswordItem) {
  if (c.myStatus === "submitted") return <StatusBadge variant="success" label={`Дууссан · ${c.myScore} оноо`} dot />;
  if (c.myStatus === "in_progress") return <StatusBadge variant="info" label="Үргэлжилж байна" dot />;
  if (c.status === "closed") return <StatusBadge variant="neutral" label="Хаагдсан" />;
  if (c.phase === "registration_not_started") return <StatusBadge variant="neutral" label="Бүртгэл эхлээгүй" />;
  if (c.phase === "registration") return <StatusBadge variant="info" label="Бүртгэл явагдаж байна" dot />;
  return <StatusBadge variant="neutral" label="Тоглоогүй" />;
}

function CardShell({ crossword, children }: { crossword: MyCrosswordItem; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card shadow-sm hover:shadow-md transition-shadow p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-foreground leading-snug line-clamp-2">{crossword.title}</h3>
        </div>
        {statusBadge(crossword)}
      </div>
      {children}
    </div>
  );
}

// Хэдийн эхэлсэн/дуусгасан оролдлоготой карт — эх логик өөрчлөгдөөгүй (attempt орж
// байгаа тул фаз/join шалгах шаардлагагүй, "орох цэгээ хэзээ ч алдахгүй" зарчим).
function ActiveAttemptCard({ crossword }: { crossword: MyCrosswordItem }) {
  return (
    <CardShell crossword={crossword}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Type className="h-3.5 w-3.5" />
          {crossword.wordCount} үг
        </span>
        <span className="flex items-center gap-1.5">
          <Puzzle className="h-3.5 w-3.5" />
          {crossword.gridRows}×{crossword.gridCols}
        </span>
      </div>

      {crossword.myScore !== null && (
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-primary shrink-0" />
          <span className="text-sm font-medium text-foreground">Таны оноо: {crossword.myScore}</span>
        </div>
      )}

      <div className="flex gap-2 mt-auto">
        {crossword.myStatus === "in_progress" && crossword.myAttemptId && (
          <Link
            href={`/crossword/${crossword.id}/play?a=${crossword.myAttemptId}`}
            className="inline-flex items-center gap-2 rounded-lg bg-warning px-4 py-2 text-sm font-medium text-warning-foreground hover:bg-warning/90 transition-colors"
          >
            <Hourglass className="h-4 w-4" /> Үргэлжлүүлэх
          </Link>
        )}
        {crossword.myStatus === "submitted" && crossword.myAttemptId && (
          <Link
            href={`/crossword/attempts/${crossword.myAttemptId}`}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            Үр дүн харах
          </Link>
        )}
      </div>
    </CardShell>
  );
}

// Бүртгэл хараахан эхлээгүй — зөвхөн мэдээлэл.
function RegistrationNotStartedCard({ crossword }: { crossword: MyCrosswordItem }) {
  return (
    <CardShell crossword={crossword}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Type className="h-3.5 w-3.5" />Хэвтээ {crossword.acrossCount} / Босоо {crossword.downCount}</span>
      </div>
      {crossword.registrationOpensAt && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarClock className="h-3.5 w-3.5" />
          {formatDateTime(crossword.registrationOpensAt)}-с бүртгэл эхэлнэ
        </div>
      )}
    </CardShell>
  );
}

// Бүртгэлийн фаз — мэдээлэл + Нэгдэх товч (тор ХАРАГДАХГҮЙ).
function RegistrationCard({ crossword }: { crossword: MyCrosswordItem }) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  function handleJoin() {
    start(async () => {
      const res = await joinCrossword(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Нэгдлээ.");
      router.refresh();
    });
  }

  return (
    <CardShell crossword={crossword}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Type className="h-3.5 w-3.5" />Хэвтээ {crossword.acrossCount} / Босоо {crossword.downCount}</span>
        <span className="flex items-center gap-1.5"><Puzzle className="h-3.5 w-3.5" />{crossword.gridRows}×{crossword.gridCols}</span>
      </div>

      <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Users className="h-3.5 w-3.5 mt-0.5 shrink-0" />
        <span className="line-clamp-2">
          {crossword.participantCount > 0
            ? `${crossword.participantCount} ажилтан нэгдсэн: ${crossword.participantNames.join(", ")}`
            : "Одоогоор хэн ч нэгдээгүй байна"}
        </span>
      </div>

      {crossword.registrationClosesAt && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarClock className="h-3.5 w-3.5" />
          {formatDateTime(crossword.registrationClosesAt)} хүртэл бүртгэнэ
        </div>
      )}

      <div className="flex gap-2 mt-auto">
        {crossword.isJoined ? (
          <StatusBadge variant="success" label="Та нэгдсэн" dot />
        ) : (
          <button
            type="button"
            onClick={handleJoin}
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            <UserCheck className="h-4 w-4" />
            {isPending ? "Нэгдэж байна..." : "Нэгдэх"}
          </button>
        )}
      </div>
    </CardShell>
  );
}

// Хамгаалалт (defense-in-depth) карт — "published" биш ("closed"/"draft") + attempt-гүй
// combo одоогоор серверээс хэзээ ч ирдэггүй ч, товчгүй энгийн мэдээллийн карт байхад
// зориулав (боломжгүй "Тоглох" товч санамсаргүй харагдахаас урьдчилан сэргийлнэ).
function UnavailableCard({ crossword }: { crossword: MyCrosswordItem }) {
  return (
    <CardShell crossword={crossword}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Type className="h-3.5 w-3.5" />Хэвтээ {crossword.acrossCount} / Босоо {crossword.downCount}</span>
      </div>
    </CardShell>
  );
}

// Тоглолт эхэлсэн, гэвч тухайн хэрэглэгч нэгдээгүй — идэвхгүй мэдээлэл, тор харагдахгүй.
function NotJoinedPlayingCard({ crossword }: { crossword: MyCrosswordItem }) {
  return (
    <CardShell crossword={crossword}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Type className="h-3.5 w-3.5" />Хэвтээ {crossword.acrossCount} / Босоо {crossword.downCount}</span>
      </div>
      <p className="text-xs text-muted-foreground">Та энэ үгийн сүлжээнд нэгдээгүй байна.</p>
    </CardShell>
  );
}

// Тоглолтын фаз, нэгдсэн (эсвэл attempt-тэй) хэрэглэгч — одоогийн "Тоглох" урсгал.
function PlayableCard({ crossword }: { crossword: MyCrosswordItem }) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  function handleStart() {
    start(async () => {
      const res = await startCrosswordAttempt(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      if (res.data.alreadyPlayed) {
        router.push(`/crossword/attempts/${res.data.attemptId}`);
        return;
      }
      router.push(`/crossword/${crossword.id}/play?a=${res.data.attemptId}`);
    });
  }

  return (
    <CardShell crossword={crossword}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Type className="h-3.5 w-3.5" />{crossword.wordCount} үг</span>
        <span className="flex items-center gap-1.5"><Puzzle className="h-3.5 w-3.5" />{crossword.gridRows}×{crossword.gridCols}</span>
      </div>

      <div className="flex gap-2 mt-auto">
        <button
          type="button"
          onClick={handleStart}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
        >
          <PlayCircle className="h-4 w-4" />
          {isPending ? "Эхлүүлж байна..." : "Тоглох"}
        </button>
      </div>
    </CardShell>
  );
}

export function CrosswordCard({ crossword }: { crossword: MyCrosswordItem }) {
  if (crossword.myStatus !== "not_started") return <ActiveAttemptCard crossword={crossword} />;
  // Хамгаалалт (defense-in-depth) — серверийн шүүлт (getMyCrosswords: "published" OR
  // миний attempt-тэй) энэ combo-г одоогоор хэзээ ч буцаадаггүй ч, товчгүй мэдээллийн
  // карт харуулж, боломжгүй "Тоглох" товч гарахаас урьдчилан сэргийлнэ.
  if (crossword.status !== "published") return <UnavailableCard crossword={crossword} />;
  if (crossword.phase === "registration_not_started") return <RegistrationNotStartedCard crossword={crossword} />;
  if (crossword.phase === "registration") return <RegistrationCard crossword={crossword} />;
  if (!crossword.isJoined) return <NotJoinedPlayingCard crossword={crossword} />;
  return <PlayableCard crossword={crossword} />;
}

export function MyCrosswordList({ crosswords }: Props) {
  if (crosswords.length === 0) {
    return <EmptyState title="Үгийн сүлжээ байхгүй байна" description="Танд одоогоор тоглох үгийн сүлжээ алга байна." />;
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {crosswords.map((c) => <CrosswordCard key={c.id} crossword={c} />)}
    </div>
  );
}
