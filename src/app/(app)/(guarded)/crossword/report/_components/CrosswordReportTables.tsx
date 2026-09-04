"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, Trophy } from "lucide-react";
import { EmptyState, DataCardField } from "@/components/shared";
import { formatNumber, formatDateTime } from "@/lib/utils/format";
import {
  getCrosswordLeaderboard,
  type CrosswordByItemRow, type CrosswordByEmployeeRow,
} from "@/server/actions/crossword-report";
import { type CrosswordLeaderboardRow } from "@/lib/crossword/leaderboard";

export function pctClass(v: number | null): string {
  if (v === null) return "text-muted-foreground";
  return v >= 90
    ? "text-green-600 dark:text-green-400"
    : v >= 70
    ? "text-amber-600 dark:text-amber-400"
    : "text-red-600 dark:text-red-400";
}

export function formatCrosswordDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function rankStyle(rank: number): string {
  if (rank === 1) return "text-amber-500";
  if (rank === 2) return "text-slate-400";
  if (rank === 3) return "text-orange-600";
  return "text-muted-foreground";
}

// Байрны тэмдэг — хүснэгт ба картад ижил.
function renderRankBadge(rank: number) {
  return (
    <span className={`font-semibold ${rankStyle(rank)}`}>
      {rank <= 3 ? <Trophy className="inline h-3.5 w-3.5 mr-1 -mt-0.5" /> : null}{rank}
    </span>
  );
}

// Дундаж %-ийн талбар — хүснэгт ба картад ижил.
function renderAvgPct(v: number | null) {
  return (
    <span className={`font-semibold ${pctClass(v)}`}>
      {v === null ? "—" : `${formatNumber(v)}%`}
    </span>
  );
}

export function ByCrosswordTable({ rows }: { rows: CrosswordByItemRow[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cache, setCache] = useState<Record<string, CrosswordLeaderboardRow[]>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);

  async function toggle(crosswordId: string) {
    if (expandedId === crosswordId) { setExpandedId(null); return; }
    setExpandedId(crosswordId);
    if (cache[crosswordId]) return;
    setLoadingId(crosswordId);
    const res = await getCrosswordLeaderboard(crosswordId);
    setLoadingId(null);
    if (res.ok) setCache((c) => ({ ...c, [crosswordId]: res.data }));
  }

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground">Үгийн сүлжээ тус бүрээр</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">Мөр дарж тэргүүлэгчдийн жагсаалтыг харна уу.</p>
      </div>
      {rows.length === 0 ? (
        <div className="p-6">
          <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд тоглогдсон үгийн сүлжээ алга." />
        </div>
      ) : (
        <>
          {/* Mobile: карт (<md) — мөр дарж дэлгэнэ */}
          <div className="md:hidden divide-y divide-border">
            {rows.map((r) => (
              <div key={r.crosswordId} className="p-4">
                <button
                  onClick={() => void toggle(r.crosswordId)}
                  className="flex w-full items-center gap-2 text-left"
                >
                  <span className="shrink-0 text-muted-foreground">
                    {expandedId === r.crosswordId ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">{r.title}</span>
                </button>
                <div className="mt-2 border-t border-border pt-1">
                  <DataCardField label="Тоглосон хүн">{formatNumber(r.takerCount)}</DataCardField>
                  <DataCardField label="Таасан">
                    {r.avgCorrectWords === null || r.totalWords === 0
                      ? "—"
                      : `${formatNumber(r.avgCorrectWords)}/${formatNumber(r.totalWords)}`}
                  </DataCardField>
                  <DataCardField label="Дундаж хугацаа">{formatCrosswordDuration(r.avgTimeSeconds)}</DataCardField>
                  <DataCardField label="Дундаж %">{renderAvgPct(r.avgScorePct)}</DataCardField>
                </div>
                {expandedId === r.crosswordId && (
                  <div className="mt-2 rounded-lg bg-muted/20 p-3">
                    <LeaderboardTable rows={cache[r.crosswordId]} loading={loadingId === r.crosswordId} />
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Хүснэгт (md-с дээш) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-6 py-3 font-medium"></th>
                  <th className="px-2 py-3 font-medium">Гарчиг</th>
                  <th className="px-4 py-3 font-medium text-right">Тоглосон хүн</th>
                  <th className="px-4 py-3 font-medium text-right">Таасан</th>
                  <th className="px-4 py-3 font-medium text-right">Дундаж хугацаа</th>
                  <th className="px-6 py-3 font-medium text-right">Дундаж %</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <Fragment key={r.crosswordId}>
                    <tr
                      onClick={() => void toggle(r.crosswordId)}
                      className="cursor-pointer border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors"
                    >
                      <td className="px-6 py-3 text-muted-foreground">
                        {expandedId === r.crosswordId ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </td>
                      <td className="px-2 py-3 text-foreground">{r.title}</td>
                      <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.takerCount)}</td>
                      <td className="px-4 py-3 text-right text-muted-foreground">
                        {r.avgCorrectWords === null || r.totalWords === 0
                          ? "—"
                          : `${formatNumber(r.avgCorrectWords)}/${formatNumber(r.totalWords)}`}
                      </td>
                      <td className="px-4 py-3 text-right text-muted-foreground">{formatCrosswordDuration(r.avgTimeSeconds)}</td>
                      <td className="px-6 py-3 text-right">{renderAvgPct(r.avgScorePct)}</td>
                    </tr>
                    {expandedId === r.crosswordId && (
                      <tr className="border-b border-border/50 last:border-0">
                        <td colSpan={6} className="bg-muted/20 px-6 py-4">
                          <LeaderboardTable rows={cache[r.crosswordId]} loading={loadingId === r.crosswordId} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function LeaderboardTable({ rows, loading }: { rows: CrosswordLeaderboardRow[] | undefined; loading: boolean }) {
  if (loading) {
    return <p className="text-xs text-muted-foreground animate-pulse">Уншиж байна...</p>;
  }
  if (!rows || rows.length === 0) {
    return <p className="text-xs text-muted-foreground">Дуусгасан оролдлого алга.</p>;
  }
  return (
    <>
      {/* Mobile: карт (<md) */}
      <div className="md:hidden space-y-2">
        {rows.map((r, i) => {
          const rank = i + 1;
          return (
            <div key={r.userId} className="rounded-lg border border-border/60 bg-card p-3">
              <div className="flex items-center gap-2">
                {renderRankBadge(rank)}
                <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">{r.lastName} {r.firstName}</span>
              </div>
              <div className="mt-1.5 border-t border-border pt-1">
                <DataCardField label="Оноо">
                  <span className="font-semibold text-foreground">{formatNumber(r.score)}</span>
                </DataCardField>
                <DataCardField label="Таасан">{formatNumber(r.correctWordsCount)}/{formatNumber(r.totalWordsCount)}</DataCardField>
                <DataCardField label="Хугацаа">{formatCrosswordDuration(r.elapsedSeconds)}</DataCardField>
                <DataCardField label="Илгээсэн">{formatDateTime(r.submittedAt)}</DataCardField>
              </div>
            </div>
          );
        })}
      </div>

      {/* Хүснэгт (md-с дээш) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="px-2 py-2 font-medium">Байр</th>
              <th className="px-2 py-2 font-medium">Ажилтан</th>
              <th className="px-2 py-2 font-medium text-right">Оноо</th>
              <th className="px-2 py-2 font-medium text-right">Таасан</th>
              <th className="px-2 py-2 font-medium text-right">Хугацаа</th>
              <th className="px-2 py-2 font-medium text-right">Илгээсэн</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const rank = i + 1;
              return (
                <tr key={r.userId} className="border-t border-border/40">
                  <td className="px-2 py-2">{renderRankBadge(rank)}</td>
                  <td className="px-2 py-2 text-foreground">{r.lastName} {r.firstName}</td>
                  <td className="px-2 py-2 text-right font-semibold text-foreground">{formatNumber(r.score)}</td>
                  <td className="px-2 py-2 text-right text-muted-foreground">{formatNumber(r.correctWordsCount)}/{formatNumber(r.totalWordsCount)}</td>
                  <td className="px-2 py-2 text-right text-muted-foreground">{formatCrosswordDuration(r.elapsedSeconds)}</td>
                  <td className="px-2 py-2 text-right text-muted-foreground">{formatDateTime(r.submittedAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function ByEmployeeTable({ rows }: { rows: CrosswordByEmployeeRow[] }) {
  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground">Ажилтнаар</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">2-с цөөн үгийн сүлжээ тоглосон ажилтны дундаж оноог бүдэг өнгөөр тэмдэглэв (хангалттай өгөгдөлгүй).</p>
      </div>
      {rows.length === 0 ? (
        <div className="p-6">
          <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд үгийн сүлжээ тоглосон ажилтан алга." />
        </div>
      ) : (
        <>
          {/* Mobile: карт (<md) */}
          <div className="md:hidden divide-y divide-border">
            {rows.map((r) => (
              <div key={r.userId} className={`p-4 ${!r.sufficient ? "opacity-60" : ""}`}>
                <p className="text-sm font-semibold text-foreground">{r.lastName} {r.firstName}</p>
                <div className="mt-2 border-t border-border pt-1">
                  <DataCardField label="Үгийн сүлжээ">{formatNumber(r.attemptCount)}</DataCardField>
                  <DataCardField label="Дундаж %">
                    {renderAvgPct(r.avgScorePct)}
                    {!r.sufficient && <span className="ml-1 text-[10px] font-normal text-muted-foreground">(хангалтгүй)</span>}
                  </DataCardField>
                </div>
              </div>
            ))}
          </div>

          {/* Хүснэгт (md-с дээш) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-6 py-3 font-medium">Ажилтан</th>
                  <th className="px-4 py-3 font-medium text-right">Үгийн сүлжээ</th>
                  <th className="px-6 py-3 font-medium text-right">Дундаж %</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.userId} className={`border-b border-border/50 last:border-0 ${!r.sufficient ? "opacity-60" : ""}`}>
                    <td className="px-6 py-3 text-foreground">{r.lastName} {r.firstName}</td>
                    <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.attemptCount)}</td>
                    <td className="px-6 py-3 text-right">
                      {renderAvgPct(r.avgScorePct)}
                      {!r.sufficient && <span className="ml-1 text-[10px] font-normal text-muted-foreground">(хангалтгүй)</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
