"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Puzzle, Type, Trophy, PlayCircle, Hourglass, CalendarClock, Users, UserCheck, Zap } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { startWordSearchAttempt, joinWordSearch } from "@/server/actions/wordsearch-play";
import type { MyWordSearchItem } from "@/server/actions/wordsearch-play";
import { formatDateTime } from "@/lib/utils/format";
import { WordSubmitDialog } from "./WordSubmitDialog";

interface Props {
  puzzles: MyWordSearchItem[];
}

function statusBadge(p: MyWordSearchItem) {
  if (p.myStatus === "submitted") return <StatusBadge variant="success" label={`Дууссан · ${p.myScore} оноо`} dot />;
  if (p.myStatus === "in_progress") return <StatusBadge variant="info" label="Үргэлжилж байна" dot />;
  if (p.status === "closed") return <StatusBadge variant="neutral" label="Хаагдсан" />;
  if (p.status === "collecting") return <StatusBadge variant="warning" label="Үг цуглуулж байна" dot />;
  if (p.phase === "registration_not_started") return <StatusBadge variant="neutral" label="Бүртгэл эхлээгүй" />;
  if (p.phase === "registration") return <StatusBadge variant="info" label="Бүртгэл явагдаж байна" dot />;
  return <StatusBadge variant="neutral" label="Тоглоогүй" />;
}

function CardShell({ puzzle, children }: { puzzle: MyWordSearchItem; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card shadow-sm hover:shadow-md transition-shadow p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-foreground leading-snug line-clamp-2">{puzzle.title}</h3>
          {puzzle.mode === "race" && (
            <p className="mt-1 flex items-center gap-1 text-xs text-warning-emphasis">
              <Zap className="h-3.5 w-3.5" aria-hidden /> Уралдаант — үгийг анх олсон хүн л авна
            </p>
          )}
        </div>
        {statusBadge(puzzle)}
      </div>
      {children}
    </div>
  );
}

// Хэдийн эхэлсэн/дуусгасан оролдлоготой карт — attempt орж байгаа тул фаз/join шалгах
// шаардлагагүй, "орох цэгээ хэзээ ч алдахгүй" зарчим (crossword-ийн ижил хэв маяг).
function ActiveAttemptCard({ puzzle }: { puzzle: MyWordSearchItem }) {
  return (
    <CardShell puzzle={puzzle}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Type className="h-3.5 w-3.5" />
          {puzzle.wordCount} үг
        </span>
        <span className="flex items-center gap-1.5">
          <Puzzle className="h-3.5 w-3.5" />
          {puzzle.gridRows}×{puzzle.gridCols}
        </span>
      </div>

      {puzzle.myScore !== null && (
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-primary shrink-0" />
          <span className="text-sm font-medium text-foreground">Таны оноо: {puzzle.myScore}</span>
        </div>
      )}

      <div className="flex gap-2 mt-auto">
        {puzzle.myStatus === "in_progress" && puzzle.myAttemptId && (
          <Link
            href={`/wordsearch/${puzzle.id}/play?a=${puzzle.myAttemptId}`}
            className="inline-flex items-center gap-2 rounded-lg bg-warning px-4 py-2 text-sm font-medium text-warning-foreground hover:bg-warning/90 transition-colors"
          >
            <Hourglass className="h-4 w-4" /> Үргэлжлүүлэх
          </Link>
        )}
        {puzzle.myStatus === "submitted" && puzzle.myAttemptId && (
          <Link
            href={`/wordsearch/attempts/${puzzle.myAttemptId}`}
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
function RegistrationNotStartedCard({ puzzle }: { puzzle: MyWordSearchItem }) {
  return (
    <CardShell puzzle={puzzle}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Type className="h-3.5 w-3.5" />{puzzle.wordCount} үг</span>
      </div>
      {puzzle.registrationOpensAt && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarClock className="h-3.5 w-3.5" />
          {formatDateTime(puzzle.registrationOpensAt)}-с бүртгэл эхэлнэ
        </div>
      )}
    </CardShell>
  );
}

// Бүртгэлийн фаз — мэдээлэл + Нэгдэх товч (тор ХАРАГДАХГҮЙ).
function RegistrationCard({ puzzle }: { puzzle: MyWordSearchItem }) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  // Зөвхөн НЭГДСЭН хэрэглэгч л admin "Тоглолт эхлүүлэх" дарахад "Тоглох" товчийг рэфрешгүйгээр
  // шууд харах ёстой (тор аль хэдийн тоглох боломжтой болсон) — SSE route зөвхөн admin ЭСВЭЛ
  // нэгдсэн оролцогчид зөвшөөрдөг тул нэгдээгүй хэрэглэгч ямар ч тохиолдолд холбогдож чадахгүй.
  useEffect(() => {
    if (!puzzle.isJoined) return;
    const es = new EventSource(`/api/wordsearch/${puzzle.id}/stream`);
    es.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type === "play_started") router.refresh();
      } catch { /* keepalive comment эсвэл танигдаагүй payload — алгасна */ }
    };
    es.onerror = () => console.debug("wordsearch registration stream алдаа/тасарлаа");
    return () => es.close();
  }, [puzzle.id, puzzle.isJoined, router]);

  function handleJoin() {
    start(async () => {
      const res = await joinWordSearch(puzzle.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Нэгдлээ.");
      router.refresh();
    });
  }

  return (
    <CardShell puzzle={puzzle}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Type className="h-3.5 w-3.5" />{puzzle.wordCount} үг</span>
        <span className="flex items-center gap-1.5"><Puzzle className="h-3.5 w-3.5" />{puzzle.gridRows}×{puzzle.gridCols}</span>
      </div>

      <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Users className="h-3.5 w-3.5 mt-0.5 shrink-0" />
        <span className="line-clamp-2">
          {puzzle.participantCount > 0
            ? `${puzzle.participantCount} ажилтан нэгдсэн: ${puzzle.participantNames.join(", ")}`
            : "Одоогоор хэн ч нэгдээгүй байна"}
        </span>
      </div>

      {puzzle.registrationClosesAt && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarClock className="h-3.5 w-3.5" />
          {formatDateTime(puzzle.registrationClosesAt)} хүртэл бүртгэнэ
        </div>
      )}

      <div className="flex gap-2 mt-auto">
        {puzzle.isJoined ? (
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
// combo одоогоор серверээс хэзээ ч ирдэггүй ч, товчгүй энгийн мэдээллийн карт байхад зориулав.
function UnavailableCard({ puzzle }: { puzzle: MyWordSearchItem }) {
  return (
    <CardShell puzzle={puzzle}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Type className="h-3.5 w-3.5" />{puzzle.wordCount} үг</span>
      </div>
    </CardShell>
  );
}

// Тоглолт эхэлсэн, гэвч тухайн хэрэглэгч нэгдээгүй — идэвхгүй мэдээлэл, тор харагдахгүй.
function NotJoinedPlayingCard({ puzzle }: { puzzle: MyWordSearchItem }) {
  return (
    <CardShell puzzle={puzzle}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Type className="h-3.5 w-3.5" />{puzzle.wordCount} үг</span>
      </div>
      <p className="text-xs text-muted-foreground">Та энэ үг олдогт нэгдээгүй байна.</p>
    </CardShell>
  );
}

// Тоглолтын фаз, нэгдсэн (эсвэл attempt-тэй) хэрэглэгч — одоогийн "Тоглох" урсгал.
function PlayableCard({ puzzle }: { puzzle: MyWordSearchItem }) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  function handleStart() {
    start(async () => {
      const res = await startWordSearchAttempt(puzzle.id);
      if (!res.ok) { toast.error(res.error); return; }
      if (res.data.alreadyPlayed) {
        router.push(`/wordsearch/attempts/${res.data.attemptId}`);
        return;
      }
      router.push(`/wordsearch/${puzzle.id}/play?a=${res.data.attemptId}`);
    });
  }

  return (
    <CardShell puzzle={puzzle}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Type className="h-3.5 w-3.5" />{puzzle.wordCount} үг</span>
        <span className="flex items-center gap-1.5"><Puzzle className="h-3.5 w-3.5" />{puzzle.gridRows}×{puzzle.gridCols}</span>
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

// RM-10: the grid does not exist yet — the participant proposes words.
function CollectingCard({ puzzle }: { puzzle: MyWordSearchItem }) {
  return (
    <CardShell puzzle={puzzle}>
      <p className="text-sm text-muted-foreground">
        Тоглоомын үгсийг оролцогчдоос цуглуулж байна. Өөрийн санал болгох үгсээ илгээнэ үү.
      </p>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Type className="h-3.5 w-3.5" aria-hidden />
          Таны илгээсэн: {puzzle.mySubmittedCount} үг
        </span>
        {puzzle.collectionClosesAt && (
          <span className="flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden />
            {formatDateTime(puzzle.collectionClosesAt)} хүртэл
          </span>
        )}
      </div>
      <div className="mt-auto">
        <WordSubmitDialog puzzleId={puzzle.id} submittedCount={puzzle.mySubmittedCount} />
      </div>
    </CardShell>
  );
}

export function WordSearchCard({ puzzle }: { puzzle: MyWordSearchItem }) {
  if (puzzle.myStatus !== "not_started") return <ActiveAttemptCard puzzle={puzzle} />;
  if (puzzle.status === "collecting") return <CollectingCard puzzle={puzzle} />;
  if (puzzle.status !== "published") return <UnavailableCard puzzle={puzzle} />;
  if (puzzle.phase === "registration_not_started") return <RegistrationNotStartedCard puzzle={puzzle} />;
  if (puzzle.phase === "registration") return <RegistrationCard puzzle={puzzle} />;
  if (!puzzle.isJoined) return <NotJoinedPlayingCard puzzle={puzzle} />;
  return <PlayableCard puzzle={puzzle} />;
}

export function MyWordSearchList({ puzzles }: Props) {
  if (puzzles.length === 0) {
    return <EmptyState title="Үг олдог байхгүй байна" description="Танд одоогоор тоглох үг олдог алга байна." />;
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {puzzles.map((p) => <WordSearchCard key={p.id} puzzle={p} />)}
    </div>
  );
}
