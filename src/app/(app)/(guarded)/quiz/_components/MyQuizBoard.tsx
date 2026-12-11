"use client";

import { useState, useMemo, type ReactNode } from "react";
import { Search, Zap, ShieldCheck, ShieldAlert, GraduationCap, FileText, Puzzle, Grid3x3, type LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { LiveSessionCard } from "./MyLiveSessionList";
import { QuizCard } from "./MyQuizList";
import { PracticeCard } from "./MyPracticeList";
import { ComplianceCard } from "./MyComplianceList";
import { CrosswordCard } from "./MyCrosswordList";
import { WordSearchCard, WordSearchSignals } from "./MyWordSearchList";
import { useLiveRefresh, QUIZ_BOARD_KINDS } from "@/lib/notifications/live";
import type { MyLiveSessionItem } from "@/server/actions/quiz-live";
import type { MyQuizItem, MyComplianceItem } from "@/server/actions/quiz-take";
import type { MyPracticeItem } from "@/server/actions/quiz-practice";
import type { MyCrosswordItem } from "@/server/actions/crossword-play";
import type { MyWordSearchItem } from "@/server/actions/wordsearch-play";

type TypeKey   = "live" | "compliance" | "standard" | "practice" | "crossword" | "wordsearch";
type StatusKey = "active" | "completed";
type DateKey   = "all" | "today" | "7d" | "30d";

interface Entry {
  key:    string;
  type:   TypeKey;
  status: StatusKey;
  title:  string;
  date:   Date | null;
  node:   ReactNode;
}

const TYPE_META: Record<TypeKey, { label: string; Icon: LucideIcon }> = {
  live:       { label: "Уралдаан",      Icon: Zap },
  compliance: { label: "Заавал",        Icon: ShieldCheck },
  standard:   { label: "Энгийн",        Icon: FileText },
  practice:   { label: "Дадлага",       Icon: GraduationCap },
  crossword:  { label: "Үгийн сүлжээ",  Icon: Puzzle },
  wordsearch: { label: "Үг олдог",      Icon: Grid3x3 },
};
const TYPE_ORDER: TypeKey[] = ["live", "compliance", "standard", "practice", "crossword", "wordsearch"];

const DATE_OPTIONS: { key: DateKey; label: string }[] = [
  { key: "all",   label: "Бүх хугацаа" },
  { key: "today", label: "Өнөөдөр" },
  { key: "7d",    label: "Сүүлийн 7 хоног" },
  { key: "30d",   label: "Сүүлийн 30 хоног" },
];

// Энгийн тестийн төлөв: тэнцсэн / оролдлого дуссан / хаагдсан → "дууссан", бусад нь "идэвхтэй".
function standardStatus(q: MyQuizItem): StatusKey {
  if (q.passed || q.attemptCount >= q.maxAttempts) return "completed";
  if (!q.windowOpen && new Date() > new Date(q.availableTo)) return "completed";
  return "active";
}

// null огноо (дадлага / огноогүй) ямагт орно — хугацаагаар алдагдуулахгүй.
function withinDate(date: Date | null, key: DateKey): boolean {
  if (key === "all" || !date) return true;
  const now = new Date();
  const d   = new Date(date);
  if (key === "today") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return d >= start;
  }
  const days   = key === "7d" ? 7 : 30;
  const cutoff = new Date(now.getTime() - days * 86_400_000);
  return d >= cutoff;
}

interface Props {
  quizzes:           MyQuizItem[];
  liveSessions:      MyLiveSessionItem[];
  practiceQuizzes:   MyPracticeItem[];
  complianceQuizzes: MyComplianceItem[];
  crosswords:        MyCrosswordItem[];
  wordsearches:      MyWordSearchItem[];
}

export function MyQuizBoard({ quizzes, liveSessions, practiceQuizzes, complianceQuizzes, crosswords, wordsearches }: Props) {
  // New tests/crosswords/word searches appear without a reload (notification signal), and the
  // board re-reads when the user comes back to the tab.
  useLiveRefresh(QUIZ_BOARD_KINDS);
  const [typeFilter,   setTypeFilter]   = useState<TypeKey | "all">("all");
  // Opens on what still needs doing; «Дууссан» / «Бүгд» show the history.
  const [statusFilter, setStatusFilter] = useState<StatusKey | "all">("active");
  const [search,       setSearch]       = useState("");
  const [dateFilter,   setDateFilter]   = useState<DateKey>("all");

  // Бүх тестийг нэг нормчилсон Entry жагсаалт болгоно (карт бүр өөрийн төрлийн компонентоор).
  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [];
    for (const s of liveSessions) {
      list.push({
        key:    `live-${s.quizId}`,
        type:   "live",
        status: s.sessionStatus === "finished" ? "completed" : "active",
        title:  s.quizTitle,
        date:   s.sessionDate ?? s.liveScheduledAt ?? null,
        node:   <LiveSessionCard session={s} />,
      });
    }
    for (const c of complianceQuizzes) {
      list.push({
        key:    `comp-${c.id}`,
        type:   "compliance",
        status: c.passed ? "completed" : "active",
        title:  c.title,
        date:   c.complianceDueAt ?? null,
        node:   <ComplianceCard quiz={c} />,
      });
    }
    for (const q of quizzes) {
      list.push({
        key:    `std-${q.id}`,
        type:   "standard",
        status: standardStatus(q),
        title:  q.title,
        date:   q.availableFrom ?? null,
        node:   <QuizCard quiz={q} />,
      });
    }
    for (const p of practiceQuizzes) {
      list.push({
        key:    `prac-${p.id}`,
        type:   "practice",
        status: "active",   // дадлага хязгааргүй — "дуусах" төлөвгүй
        title:  p.title,
        date:   null,
        node:   <PracticeCard quiz={p} />,
      });
    }
    for (const c of crosswords) {
      list.push({
        key:    `cw-${c.id}`,
        type:   "crossword",
        status: c.myStatus === "submitted" ? "completed" : "active",
        title:  c.title,
        date:   null,
        node:   <CrosswordCard crossword={c} />,
      });
    }
    for (const w of wordsearches) {
      list.push({
        key:    `ws-${w.id}`,
        type:   "wordsearch",
        status: w.myStatus === "submitted" ? "completed" : "active",
        title:  w.title,
        date:   null,
        node:   <WordSearchCard puzzle={w} />,
      });
    }
    return list;
  }, [quizzes, liveSessions, practiceQuizzes, complianceQuizzes, crosswords, wordsearches]);

  // Аль төрөл бодит өгөгдөлтэй вэ — хоосон табыг нуухад
  const availableTypes = useMemo(() => {
    const set = new Set<TypeKey>();
    for (const e of entries) set.add(e.type);
    return TYPE_ORDER.filter((t) => set.has(t));
  }, [entries]);

  const searchLower = search.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      entries.filter((e) => {
        if (typeFilter !== "all" && e.type !== typeFilter) return false;
        if (statusFilter !== "all" && e.status !== statusFilter) return false;
        if (searchLower && !e.title.toLowerCase().includes(searchLower)) return false;
        if (!withinDate(e.date, dateFilter)) return false;
        return true;
      }),
    [entries, typeFilter, statusFilter, searchLower, dateFilter],
  );

  // Шүүлтийн дараа төрлөөр бүлэглэж, толгойтойгоор харуулна
  const grouped = useMemo(
    () => TYPE_ORDER.map((t) => ({ type: t, items: filtered.filter((e) => e.type === t) })).filter((g) => g.items.length > 0),
    [filtered],
  );

  const lockedCompliance = complianceQuizzes.filter((c) => c.locked);
  const hasAnything = entries.length > 0;

  const tabBase = "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors";

  return (
    <div className="space-y-5">
      {/* RM-10b: one live stream for all word search cards (whatever the filters show) */}
      <WordSearchSignals puzzles={wordsearches} />
      {/* Заавал тест хаалтын сэрэмжлүүлэг — шүүлтээс үл хамааран ямагт дээр */}
      {lockedCompliance.length > 0 && (
        <div className="rounded-xl border border-danger/30 bg-danger-subtle p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-6 w-6 text-danger shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-danger-emphasis">Заавал тестэд тэнцэх шаардлагатай</p>
              <p className="text-sm text-danger-emphasis">
                Та дараах заавал тест(үүд)-д тэнцэх ёстой. Тэнцтэл системийн бусад хэсэгт хандах боломжгүй.
              </p>
              <ul className="text-sm text-danger-emphasis list-disc list-inside pt-1">
                {lockedCompliance.map((q) => <li key={q.id}>{q.title}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}

      {hasAnything && (
        <>
          {/* Toolbar: хайлт + огноо */}
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Тестийн нэрээр хайх…"
                className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as DateKey)}
              className="rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {DATE_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </div>

          {/* Төрлийн таб + төлөвийн pill */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setTypeFilter("all")}
                className={[tabBase, typeFilter === "all" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"].join(" ")}
              >
                Бүгд
              </button>
              {availableTypes.map((t) => {
                const { label, Icon } = TYPE_META[t];
                return (
                  <button
                    key={t}
                    onClick={() => setTypeFilter(t)}
                    className={[tabBase, typeFilter === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"].join(" ")}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-1 rounded-lg border border-border p-0.5">
              {([["all", "Бүгд"], ["active", "Идэвхтэй"], ["completed", "Дууссан"]] as const).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setStatusFilter(k)}
                  className={[
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    statusFilter === k ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
                  ].join(" ")}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Үр дүн */}
          {grouped.length === 0 ? (
            statusFilter === "active" && !search && typeFilter === "all" && dateFilter === "all" ? (
              <EmptyState title="Идэвхтэй тест алга" description="Өмнөх тестүүдээ харахын тулд «Дууссан» эсвэл «Бүгд»-ийг сонгоно уу." />
            ) : (
              <EmptyState title="Тохирох тест олдсонгүй" description="Шүүлт эсвэл хайлтаа өөрчилж үзнэ үү." />
            )
          ) : (
            <div className="space-y-8">
              {grouped.map(({ type, items }) => {
                const { label, Icon } = TYPE_META[type];
                return (
                  <section key={type}>
                    <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-widest mb-3 flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5" />
                      {label} тест
                      <span className="text-muted-foreground normal-case tracking-normal font-normal">({items.length})</span>
                    </h2>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {items.map((e) => <div key={e.key}>{e.node}</div>)}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {!hasAnything && (
        <EmptyState title="Тест байхгүй байна" description="Танд одоогоор тест оногдоогүй байна." />
      )}
    </div>
  );
}
