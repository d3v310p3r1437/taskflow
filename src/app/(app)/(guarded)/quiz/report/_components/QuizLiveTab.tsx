"use client";

import { useState, useEffect } from "react";
import {
  Trophy, Users, Gauge, Target, Crown, Flame, Zap, Timer, Medal, Scale,
  ChevronLeft, ChevronRight,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { formatDate, formatNumber } from "@/lib/utils/format";
import type { LiveReportData, LiveHighlight, LiveLeaderRow } from "@/server/actions/quiz-report";
import { QuizCategoryChart } from "./QuizCategoryChart";
import { QuizLiveTrendChart } from "./QuizLiveTrendChart";

const SESSIONS_PAGE_SIZE = 15;

function formatDuration(sec: number): string {
  if (sec <= 0) return "—";
  if (sec < 60) return `${formatNumber(sec)} сек`;
  const min = Math.round(sec / 60);
  return `${formatNumber(min)} мин`;
}

const MEDALS = ["🥇", "🥈", "🥉"];

interface Props {
  data:   LiveReportData;
  isSelf: boolean;
}

export function QuizLiveTab({ data, isSelf }: Props) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-foreground">Уралдаан (live)</h2>
        <p className="text-xs text-muted-foreground">
          Онооны шкал: хурдны оноо (хурдан + зөв). Энгийн тестийн %-тэй хольж болохгүй.
        </p>
      </div>

      {/* ── Тоон үзүүлэлт ─────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard icon={Trophy} color="text-amber-500" label="Нийт уралдаан"
          value={`${formatNumber(data.totalSessions)} ш`} hint="Зохион байгуулсан" />
        {!isSelf && (
          <>
            <StatCard icon={Users} color="text-sky-500" label="Нийт оролцогч"
              value={`${formatNumber(data.uniqueParticipants)} хүн`} hint="Давхцалгүй" />
            <StatCard icon={Gauge} color="text-violet-500" label="Дундаж оролцогч"
              value={data.avgParticipantsPerSession === null ? "—" : formatNumber(data.avgParticipantsPerSession)}
              hint="Уралдаан тутам" />
          </>
        )}
        <StatCard icon={Target} color="text-green-500" label="Дундаж зөв хариулт"
          value={data.avgCorrectPct === null ? "—" : `${formatNumber(data.avgCorrectPct)}%`} hint="Бүх хариултаас" />
      </div>

      {/* ── Онцлох ажилтан / уралдаан ──────────────────────────── */}
      {!isSelf && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <HighlightCard icon={Crown} color="text-amber-500" label="Хамгийн өндөр нийт дундаж оноо"
            hl={data.topAvgEmployee} suffix="оноо" note="≥2 уралдаанд оролцсоноос" />
          <HighlightCard icon={Scale} color="text-emerald-500" label="Хамгийн өндөр 1 асуултын дундаж"
            hl={data.topAvgPerQEmployee} suffix="оноо/асуулт" note="Уралдааны уртаас хамааралгүй · ≥2 уралдаан" />
          <HighlightCard icon={Zap} color="text-rose-500" label="Нэг уралдааны дээд оноо"
            hl={data.topSingleScore} suffix="оноо" />
          <HighlightCard icon={Flame} color="text-orange-500" label="Хамгийн идэвхтэй оролцогч"
            hl={data.mostActiveEmployee} suffix="уралдаан" />
        </div>
      )}

      {/* ── Хугацааны хүрээ ────────────────────────────────────── */}
      {(data.longestSession || data.shortestSession) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <DurationCard icon={Timer} color="text-indigo-500" label="Хамгийн урт уралдаан" hl={data.longestSession} />
          <DurationCard icon={Timer} color="text-teal-500" label="Хамгийн богино уралдаан" hl={data.shortestSession} />
        </div>
      )}

      {/* ── Топ оролцогчид (leaderboard) ───────────────────────── */}
      {!isSelf && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <LeaderboardCard
            title="Нийт дундаж оноогоор — топ 5"
            rows={data.topByAvg}
            metric={(r) => (r.avgScore === null ? "—" : formatNumber(r.avgScore))}
            sub={(r) => `${formatNumber(r.sessionCount)} уралдаан`}
          />
          <LeaderboardCard
            title="1 асуултын дундаж оноогоор — топ 5"
            rows={data.topByPerQ}
            metric={(r) => (r.avgPerQuestion === null ? "—" : formatNumber(r.avgPerQuestion))}
            sub={(r) => `${formatNumber(r.sessionCount)} уралдаан`}
          />
          <LeaderboardCard
            title="Дээд оноогоор — топ 5"
            rows={data.topByBest}
            metric={(r) => formatNumber(r.bestScore)}
            sub={(r) => `${formatNumber(r.sessionCount)} уралдаан`}
          />
        </div>
      )}

      {/* ── График: ангилал + сарын идэвхжил ───────────────────── */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Ангилалаар гүйцэтгэл</h3>
          <p className="mb-4 text-xs text-muted-foreground">Уралдааны ангилал тус бүрийн зөв хариултын хувь.</p>
          <QuizCategoryChart data={data.categories} />
        </div>
        <TrendPanel monthly={data.trendMonthly} daily={data.trendDaily} />
      </div>

      {/* ── Уралдаануудын жагсаалт (хуудаслалт) ────────────────── */}
      <SessionsTable sessions={data.sessions} />
    </div>
  );
}

// ── Trend panel (өдөр / сар сэлгэлт) ───────────────────────────

function TrendPanel({ monthly, daily }: {
  monthly: { label: string; count: number }[];
  daily:   { label: string; count: number }[];
}) {
  const [granularity, setGranularity] = useState<"day" | "month">("month");
  const rows = granularity === "day" ? daily : monthly;

  return (
    <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
      <div className="mb-1 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Идэвхжил</h3>
          <p className="text-xs text-muted-foreground">
            {granularity === "day" ? "Өдөр бүр" : "Сар бүр"} зохион байгуулсан уралдааны тоо.
          </p>
        </div>
        <div className="inline-flex shrink-0 rounded-lg border border-border p-0.5">
          {([["day", "Өдөр"], ["month", "Сар"]] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setGranularity(key)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                granularity === key
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3">
        <QuizLiveTrendChart data={rows} />
      </div>
    </div>
  );
}

// ── Sessions table with pagination ─────────────────────────────

function SessionsTable({ sessions }: { sessions: LiveReportData["sessions"] }) {
  const [page, setPage] = useState(1);
  // Огноо/scope шүүлт өөрчлөгдөж жагсаалт шинэчлэгдвэл 1-р хуудас руу буцна.
  useEffect(() => setPage(1), [sessions]);

  const total      = sessions.length;
  const pageCount  = Math.max(1, Math.ceil(total / SESSIONS_PAGE_SIZE));
  const current    = Math.min(page, pageCount);
  const start      = (current - 1) * SESSIONS_PAGE_SIZE;
  const pageRows   = sessions.slice(start, start + SESSIONS_PAGE_SIZE);

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-foreground">Уралдаан тус бүрээр</h3>
        {total > 0 && (
          <span className="text-xs text-muted-foreground">Нийт {formatNumber(total)} уралдаан</span>
        )}
      </div>

      {total === 0 ? (
        <div className="p-6">
          <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд уралдаан алга." />
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-6 py-3 font-medium">Тест</th>
                  <th className="px-4 py-3 font-medium">Огноо</th>
                  <th className="px-4 py-3 font-medium text-right">Оролцогч</th>
                  <th className="px-4 py-3 font-medium text-right">Дундаж оноо</th>
                  <th className="px-6 py-3 font-medium text-right">Дээд оноо</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r) => (
                  <tr key={r.sessionId} className="border-b border-border/50 last:border-0">
                    <td className="px-6 py-3 text-foreground">{r.quizTitle}</td>
                    <td className="px-4 py-3 text-muted-foreground">{r.startedAt ? formatDate(r.startedAt) : "—"}</td>
                    <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.participantCount)}</td>
                    <td className="px-4 py-3 text-right text-foreground">{r.avgScore === null ? "—" : formatNumber(r.avgScore)}</td>
                    <td className="px-6 py-3 text-right font-semibold text-amber-600 dark:text-amber-400">{formatNumber(r.maxScore)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pageCount > 1 && (
            <div className="flex items-center justify-between gap-3 px-6 py-3 border-t border-border">
              <span className="text-xs text-muted-foreground">
                {formatNumber(start + 1)}–{formatNumber(start + pageRows.length)} / {formatNumber(total)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={current <= 1}
                  className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Өмнөх
                </button>
                <span className="text-xs text-muted-foreground">{formatNumber(current)} / {formatNumber(pageCount)}</span>
                <button
                  onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                  disabled={current >= pageCount}
                  className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  Дараах <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Small building blocks ──────────────────────────────────────

function StatCard({ icon: Icon, color, label, value, hint }: {
  icon: LucideIcon; color: string; label: string; value: string; hint: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${color}`} />
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <div className="mt-2 text-2xl font-bold text-foreground">{value}</div>
      <div className="mt-0.5 text-[10px] text-muted-foreground">{hint}</div>
    </div>
  );
}

function HighlightCard({ icon: Icon, color, label, hl, suffix, note }: {
  icon: LucideIcon; color: string; label: string; hl: LiveHighlight; suffix: string; note?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${color}`} />
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      {hl === null ? (
        <div className="mt-2 text-sm text-muted-foreground">Хангалттай өгөгдөл алга</div>
      ) : (
        <>
          <div className="mt-2 truncate text-base font-semibold text-foreground" title={hl.name}>{hl.name}</div>
          <div className="mt-0.5 text-sm text-muted-foreground">
            <span className="font-bold text-foreground">{formatNumber(hl.value)}</span> {suffix}
            {hl.sub && <span className="ml-1 truncate">· {hl.sub}</span>}
          </div>
        </>
      )}
      {note && <div className="mt-1 text-[10px] text-muted-foreground">{note}</div>}
    </div>
  );
}

function DurationCard({ icon: Icon, color, label, hl }: {
  icon: LucideIcon; color: string; label: string; hl: LiveHighlight;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${color}`} />
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      {hl === null ? (
        <div className="mt-2 text-sm text-muted-foreground">—</div>
      ) : (
        <>
          <div className="mt-2 text-2xl font-bold text-foreground">{formatDuration(hl.value)}</div>
          <div className="mt-0.5 truncate text-[10px] text-muted-foreground" title={hl.name}>{hl.name}</div>
        </>
      )}
    </div>
  );
}

function LeaderboardCard({ title, rows, metric, sub }: {
  title: string;
  rows: LiveLeaderRow[];
  metric: (r: LiveLeaderRow) => string;
  sub: (r: LiveLeaderRow) => string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border flex items-center gap-2">
        <Medal className="h-4 w-4 text-amber-500" />
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      {rows.length === 0 ? (
        <div className="p-6">
          <EmptyState title="Өгөгдөл байхгүй" description="Оролцогч алга." />
        </div>
      ) : (
        <ul className="divide-y divide-border/50">
          {rows.map((r, i) => (
            <li key={r.userId} className="flex items-center gap-3 px-6 py-3">
              <span className="w-6 text-center text-sm">{MEDALS[i] ?? <span className="text-muted-foreground">{i + 1}</span>}</span>
              <span className="flex-1 min-w-0 truncate text-sm text-foreground">{r.name}</span>
              <span className="text-xs text-muted-foreground">{sub(r)}</span>
              <span className="w-12 text-right text-sm font-semibold text-amber-600 dark:text-amber-400">{metric(r)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
