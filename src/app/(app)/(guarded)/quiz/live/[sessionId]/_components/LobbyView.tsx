"use client";

import { useTransition, useState, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Users, Zap, Clock, ListChecks, Hourglass, Tag, BarChart3, LogOut, X, CheckCircle2, CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { startLiveSession, leaveLiveSession, removeParticipant } from "@/server/actions/quiz-live";
import type { LiveStatePayload, LobbyInfo } from "@/lib/live-quiz-queries";

interface Props {
  sessionId:  string;
  state:      LiveStatePayload;
  isHost:     boolean;
  userId:     string;
  lobbyInfo:  LobbyInfo;
}

const DIFF_META: { key: "easy" | "medium" | "hard"; label: string; cls: string }[] = [
  { key: "easy",   label: "Хялбар", cls: "bg-green-500/20 text-green-300" },
  { key: "medium", label: "Дунд",   cls: "bg-yellow-500/20 text-yellow-300" },
  { key: "hard",   label: "Хэцүү",  cls: "bg-red-500/20 text-red-300" },
];

function formatDuration(sec: number): string {
  if (sec <= 0) return "—";
  if (sec < 60) return `${sec} сек`;
  const min = Math.round(sec / 60);
  return `≈ ${min} мин`;
}

export function LobbyView({ sessionId, state, isHost, userId, lobbyInfo }: Props) {
  const router = useRouter();
  const [isStarting, start] = useTransition();
  const [isLeaving, leave]  = useTransition();
  const [isKicking, kick]   = useTransition();

  const { participantLimit } = lobbyInfo;
  const count  = state.participants.length;
  const isFull = participantLimit !== null && count >= participantLimit;

  function handleStart() {
    start(async () => {
      const res = await startLiveSession(sessionId);
      if (!res.ok) toast.error(res.error);
    });
  }

  function handleLeave() {
    leave(async () => {
      const res = await leaveLiveSession(sessionId);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Та уралдаанаас гарлаа.");
      router.push("/quiz");
    });
  }

  function handleKick(targetUserId: string, name: string) {
    kick(async () => {
      const res = await removeParticipant(sessionId, targetUserId);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`${name} хасагдлаа.`);
    });
  }

  const durationLabel =
    lobbyInfo.minDuration === lobbyInfo.maxDuration
      ? `Асуулт бүр ${lobbyInfo.minDuration} сек`
      : `${lobbyInfo.minDuration}–${lobbyInfo.maxDuration} сек`;

  const rules = [
    "Нэг асуултад нэг л удаа хариулна.",
    "Хугацаа дуусмагц дараагийн асуулт руу автоматаар шилжинэ.",
    "Зохион байгуулагч эхлүүлэхэд бүх оролцогч зэрэг эхэлнэ.",
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-950 via-purple-900 to-indigo-950 flex flex-col items-center justify-center p-4 gap-6">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-sm text-white/70 mb-2">
          <div className="h-2 w-2 rounded-full bg-green-400 animate-pulse" />
          Lobby — хүлээж байна
        </div>
        <h1 className="text-3xl font-bold text-white">{state.quizTitle}</h1>
        <p className="text-white/60">{lobbyInfo.questionCount} асуулт</p>
        {lobbyInfo.scheduledStartAt && (
          <ScheduledCountdown iso={lobbyInfo.scheduledStartAt} />
        )}
      </div>

      <div className="w-full max-w-4xl grid gap-5 lg:grid-cols-2 items-start">
        {/* ── Тэмцээний дүрэм ──────────────────────────────── */}
        <div className="rounded-2xl bg-white/10 backdrop-blur border border-white/20 p-5 space-y-4">
          <div className="flex items-center gap-2 text-white font-semibold">
            <Zap className="h-4 w-4 text-amber-300" />
            Тэмцээний дүрэм
          </div>

          <div className="grid grid-cols-2 gap-3">
            <InfoTile icon={<ListChecks className="h-4 w-4" />} label="Асуулт" value={`${lobbyInfo.questionCount}`} />
            <InfoTile icon={<Clock className="h-4 w-4" />} label="Хугацаа" value={durationLabel} />
            <InfoTile icon={<Hourglass className="h-4 w-4" />} label="Нийт хугацаа" value={formatDuration(lobbyInfo.totalTimeSeconds)} />
            <InfoTile
              icon={<Users className="h-4 w-4" />}
              label="Оролцогч"
              value={participantLimit !== null ? `${count}/${participantLimit}` : `${count}`}
            />
          </div>

          {/* Ангилал */}
          {lobbyInfo.categories.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs text-white/60">
                <Tag className="h-3.5 w-3.5" /> Ангилал
              </div>
              <div className="flex flex-wrap gap-1.5">
                {lobbyInfo.categories.map((c) => (
                  <span key={c} className="rounded-md bg-white/10 px-2 py-0.5 text-xs text-white/80">{c}</span>
                ))}
              </div>
            </div>
          )}

          {/* Хүндрэл */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs text-white/60">
              <BarChart3 className="h-3.5 w-3.5" /> Хүндрэл
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DIFF_META.filter((d) => lobbyInfo.difficultyCounts[d.key] > 0).map((d) => (
                <span key={d.key} className={`rounded-md px-2 py-0.5 text-xs font-medium ${d.cls}`}>
                  {d.label} · {lobbyInfo.difficultyCounts[d.key]}
                </span>
              ))}
            </div>
          </div>

          {/* Оноо тайлбар */}
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/20 px-3 py-2.5 text-xs text-amber-200/90 flex items-start gap-2">
            <Zap className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
            <span>Хурдан бөгөөд зөв хариулбал илүү оноо авна — асуулт бүрд хамгийн ихдээ <strong>1000</strong> оноо.</span>
          </div>

          {/* Дүрэм */}
          <ul className="space-y-1.5">
            {rules.map((r) => (
              <li key={r} className="flex items-start gap-2 text-xs text-white/70">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-violet-300" />
                {r}
              </li>
            ))}
          </ul>
        </div>

        {/* ── Оролцогчид ───────────────────────────────────── */}
        <div className="rounded-2xl bg-white/10 backdrop-blur border border-white/20 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-white font-semibold">
              <Users className="h-4 w-4" />
              Нэгдсэн оролцогчид ({participantLimit !== null ? `${count}/${participantLimit}` : count})
            </div>
            {isFull && (
              <span className="rounded-full bg-red-500/20 px-2.5 py-0.5 text-xs font-medium text-red-300">Дүүрсэн</span>
            )}
          </div>

          {count === 0 ? (
            <p className="text-white/50 text-sm text-center py-4">Одоогоор хэн ч нэгдээгүй байна...</p>
          ) : (
            <ul className="space-y-2 max-h-64 overflow-y-auto">
              {state.participants.map((p) => (
                <li
                  key={p.userId}
                  className="flex items-center gap-3 rounded-xl bg-white/10 px-4 py-2.5"
                >
                  <div className="h-8 w-8 rounded-full bg-violet-500 flex items-center justify-center text-white text-sm font-semibold shrink-0">
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="text-white text-sm font-medium flex-1 min-w-0 truncate">
                    {p.name}
                    {p.userId === userId && <span className="text-white/50"> (та)</span>}
                  </span>
                  {/* Зохион байгуулагч бусдыг хасна (өөрийгөө биш). Зөвхөн lobby-д харагдана. */}
                  {isHost && p.userId !== userId && (
                    <button
                      onClick={() => handleKick(p.userId, p.name)}
                      disabled={isKicking}
                      className="shrink-0 rounded-lg p-1.5 text-white/50 hover:text-red-300 hover:bg-white/10 disabled:opacity-40 transition-colors"
                      title="Хасах"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Host controls / participant status */}
      {isHost ? (
        <button
          onClick={handleStart}
          disabled={isStarting || count === 0}
          className="inline-flex items-center gap-2 rounded-2xl bg-green-500 hover:bg-green-400 disabled:opacity-50 disabled:cursor-not-allowed px-8 py-4 text-lg font-bold text-white transition-all shadow-lg shadow-green-500/30 active:scale-95"
        >
          <Zap className="h-5 w-5" />
          {isStarting ? "Эхлүүлж байна..." : "Уралдаан эхлүүлэх"}
        </button>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center gap-2 text-white/60 text-sm">
            <Clock className="h-4 w-4 animate-spin" style={{ animationDuration: "3s" }} />
            Зохион байгуулагч эхлүүлэхийг хүлээж байна...
          </div>
          <button
            onClick={handleLeave}
            disabled={isLeaving}
            className="inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-50 px-5 py-2.5 text-sm font-medium text-white/80 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            {isLeaving ? "Гарч байна..." : "Гарах"}
          </button>
        </div>
      )}
    </div>
  );
}

// Тогтоосон эхлэх цаг хүртэлх countdown — ЗӨВХӨН ХАРУУЛАХ. Бодит эхлэлтийг сервер (tick)
// хийж, SSE-ээр бүх оролцогчийг зэрэг шилжүүлнэ. Клиентийн цаг эхлэлтийг жолоодохгүй.
function ScheduledCountdown({ iso }: { iso: string }) {
  const target = new Date(iso).getTime();
  const [remainingMs, setRemainingMs] = useState(() => target - Date.now());

  useEffect(() => {
    const id = setInterval(() => setRemainingMs(target - Date.now()), 1000);
    return () => clearInterval(id);
  }, [target]);

  if (remainingMs <= 0) {
    return (
      <div className="inline-flex items-center gap-2 rounded-full bg-green-500/20 px-4 py-1.5 text-sm font-medium text-green-200">
        <Zap className="h-4 w-4 animate-pulse" />
        Эхэлж байна...
      </div>
    );
  }

  const totalSec = Math.floor(remainingMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  const label = h > 0 ? `${h}:${pad(mm)}:${pad(ss)}` : `${pad(mm)}:${pad(ss)}`;

  return (
    <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-sm text-white/80">
      <CalendarClock className="h-4 w-4 text-amber-300" />
      Автоматаар эхлэхэд: <span className="font-mono font-semibold text-white tabular-nums">{label}</span>
    </div>
  );
}

function InfoTile({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-xs text-white/50">
        {icon}
        {label}
      </div>
      <p className="text-white font-semibold text-sm mt-1">{value}</p>
    </div>
  );
}
