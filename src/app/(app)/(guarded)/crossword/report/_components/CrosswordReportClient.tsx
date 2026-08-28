"use client";

import { Fragment, useState } from "react";
import { Search, Puzzle, ClipboardList, Percent, Timer, ChevronDown, ChevronRight, Trophy } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { formatNumber, formatDateTime } from "@/lib/utils/format";
import {
  getCrosswordReport, getCrosswordLeaderboard,
  type CrosswordReportData, type CrosswordByItemRow, type CrosswordByEmployeeRow, type CrosswordLeaderboardRow,
} from "@/server/actions/crossword-report";

function pctClass(v: number | null): string {
  if (v === null) return "text-muted-foreground";
  return v >= 90
    ? "text-green-600 dark:text-green-400"
    : v >= 70
    ? "text-amber-600 dark:text-amber-400"
    : "text-red-600 dark:text-red-400";
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface Props {
  initial: CrosswordReportData;
}

export function CrosswordReportClient({ initial }: Props) {
  const [startInput, setStartInput] = useState("");
  const [endInput, setEndInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [data, setData] = useState<CrosswordReportData>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasFilter = startInput !== "" || endInput !== "";

  async function apply(startDate?: string, endDate?: string) {
    setLoading(true);
    setError(null);
    const res = await getCrosswordReport({
      startDate: startDate ?? (startInput || undefined),
      endDate:   endDate   ?? (endInput   || undefined),
    });
    setLoading(false);
    if (!res.ok) { setError(res.error); return; }
    setData(res.data);
  }

  function reset() {
    setStartInput("");
    setEndInput("");
    void apply("", "");
  }

  const m = data.metrics;
  const cards: { label: string; value: string; hint: string; icon: LucideIcon; color: string }[] = [
    { label: "Нийт үгийн сүлжээ", value: `${formatNumber(m.totalCrosswords)} ш`, hint: "Тоглогдсон",   icon: Puzzle,        color: "text-sky-500" },
    { label: "Оролдлого",    value: `${formatNumber(m.totalAttempts)} ш`,   hint: "Дуусгасан",         icon: ClipboardList, color: "text-indigo-500" },
    { label: "Дундаж оноо",  value: m.avgScorePct === null ? "—" : `${formatNumber(m.avgScorePct)}%`, hint: "Зөв үсгийн хувь", icon: Percent, color: "text-amber-500" },
    { label: "Дундаж хугацаа", value: formatDuration(m.avgTimeSeconds), hint: "мин:сек", icon: Timer, color: "text-violet-500" },
  ];

  return (
    <div className="space-y-6">
      {/* Date filter bar */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Эхлэх огноо</label>
          <input
            type="date"
            value={startInput}
            onChange={(e) => setStartInput(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Дуусах огноо</label>
          <input
            type="date"
            value={endInput}
            onChange={(e) => setEndInput(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <button
          onClick={() => apply()}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
        >
          <Search className="h-4 w-4" />
          Хайх
        </button>
        {hasFilter && (
          <button
            onClick={reset}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors"
          >
            Цэвэрлэх
          </button>
        )}
        {loading && <span className="text-xs text-muted-foreground animate-pulse">Уншиж байна...</span>}
      </div>

      {/* Гарчгаар хайх — client-side, аль хэдийн ачаалагдсан жагсаалт дотор */}
      <div className="flex items-center gap-2 rounded-xl border border-border bg-card p-3 shadow-sm">
        <Search className="h-4 w-4 text-muted-foreground shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Гарчгаар хайх..."
          className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-6 text-center text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Metric cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center gap-2">
              <c.icon className={`h-4 w-4 ${c.color}`} />
              <span className="text-xs text-muted-foreground">{c.label}</span>
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">{c.value}</div>
            <div className="mt-0.5 text-[10px] text-muted-foreground">{c.hint}</div>
          </div>
        ))}
      </div>

      <ByCrosswordTable rows={data.byCrossword.filter((r) => r.title.toLowerCase().includes(searchQuery.trim().toLowerCase()))} />
      <ByEmployeeTable rows={data.byEmployee} />
    </div>
  );
}

function rankStyle(rank: number): string {
  if (rank === 1) return "text-amber-500";
  if (rank === 2) return "text-slate-400";
  if (rank === 3) return "text-orange-600";
  return "text-muted-foreground";
}

function ByCrosswordTable({ rows }: { rows: CrosswordByItemRow[] }) {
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
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-6 py-3 font-medium"></th>
                <th className="px-2 py-3 font-medium">Гарчиг</th>
                <th className="px-4 py-3 font-medium text-right">Тоглосон хүн</th>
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
                    <td className="px-4 py-3 text-right text-muted-foreground">{formatDuration(r.avgTimeSeconds)}</td>
                    <td className={`px-6 py-3 text-right font-semibold ${pctClass(r.avgScorePct)}`}>
                      {r.avgScorePct === null ? "—" : `${formatNumber(r.avgScorePct)}%`}
                    </td>
                  </tr>
                  {expandedId === r.crosswordId && (
                    <tr className="border-b border-border/50 last:border-0">
                      <td colSpan={5} className="bg-muted/20 px-6 py-4">
                        <LeaderboardTable rows={cache[r.crosswordId]} loading={loadingId === r.crosswordId} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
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
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="px-2 py-2 font-medium">Байр</th>
            <th className="px-2 py-2 font-medium">Ажилтан</th>
            <th className="px-2 py-2 font-medium text-right">Оноо</th>
            <th className="px-2 py-2 font-medium text-right">Хугацаа</th>
            <th className="px-2 py-2 font-medium text-right">Илгээсэн</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const rank = i + 1;
            return (
              <tr key={r.userId} className="border-t border-border/40">
                <td className={`px-2 py-2 font-semibold ${rankStyle(rank)}`}>
                  {rank <= 3 ? <Trophy className="inline h-3.5 w-3.5 mr-1 -mt-0.5" /> : null}{rank}
                </td>
                <td className="px-2 py-2 text-foreground">{r.lastName} {r.firstName}</td>
                <td className="px-2 py-2 text-right font-semibold text-foreground">{formatNumber(r.score)}</td>
                <td className="px-2 py-2 text-right text-muted-foreground">{formatDuration(r.elapsedSeconds)}</td>
                <td className="px-2 py-2 text-right text-muted-foreground">{formatDateTime(r.submittedAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ByEmployeeTable({ rows }: { rows: CrosswordByEmployeeRow[] }) {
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
        <div className="overflow-x-auto">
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
                  <td className={`px-6 py-3 text-right font-semibold ${pctClass(r.avgScorePct)}`}>
                    {r.avgScorePct === null ? "—" : `${formatNumber(r.avgScorePct)}%`}
                    {!r.sufficient && <span className="ml-1 text-[10px] font-normal text-muted-foreground">(хангалтгүй)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
