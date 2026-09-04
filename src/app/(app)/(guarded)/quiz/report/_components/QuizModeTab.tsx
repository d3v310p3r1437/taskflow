import {
  ClipboardList, CheckCircle2, XCircle, Percent, GraduationCap, Users, ShieldCheck, Dumbbell,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EmptyState, DataCardField } from "@/components/shared";
import { formatNumber } from "@/lib/utils/format";
import type {
  QuizModeReportData,
  QuizModeReportMode,
  QuizStandardQuizRow,
  QuizStandardEmployeeRow,
} from "@/server/actions/quiz-report";
import { QuizCategoryChart } from "./QuizCategoryChart";

interface ModeConfig {
  title:    string;
  subtitle: string;
  icon:     LucideIcon;
  showPass: boolean;   // тэнцсэн/тэнцээгүй ойлголт бий эсэх
  passLabel:   string;
  failLabel:   string;
}

const MODE_CONFIG: Record<QuizModeReportMode, ModeConfig> = {
  standard: {
    title:    "Энгийн тест",
    subtitle: "Онооны шкал: 0–100%. Дуусгасан оролдлогоор.",
    icon:     ClipboardList,
    showPass: true,
    passLabel: "Тэнцсэн",
    failLabel: "Тэнцээгүй",
  },
  compliance: {
    title:    "Заавал тест",
    subtitle: "Заавал өгөх тест. Тэнцээгүй ажилтан системийн хандалт хаагдана.",
    icon:     ShieldCheck,
    showPass: true,
    passLabel: "Тэнцсэн",
    failLabel: "Тэнцээгүй",
  },
  practice: {
    title:    "Дадлага",
    subtitle: "Хувь хүний бэлтгэл. Тэнцэх шаардлагагүй, дүнд нөлөөлөхгүй.",
    icon:     Dumbbell,
    showPass: false,
    passLabel: "Тэнцсэн",
    failLabel: "Тэнцээгүй",
  },
};

function pctClass(v: number | null): string {
  if (v === null) return "text-muted-foreground";
  return v >= 90
    ? "text-green-600 dark:text-green-400"
    : v >= 70
    ? "text-amber-600 dark:text-amber-400"
    : "text-red-600 dark:text-red-400";
}

// Дундаж %-ийн нүд/талбар — хүснэгт ба картад ижил.
function renderPct(v: number | null) {
  return (
    <span className={`font-semibold ${pctClass(v)}`}>
      {v === null ? "—" : `${formatNumber(v)}%`}
    </span>
  );
}

interface Props {
  data:   QuizModeReportData;
  isSelf: boolean;
}

export function QuizModeTab({ data, isSelf }: Props) {
  const cfg = MODE_CONFIG[data.mode];
  const m   = data.metrics;

  const cards: { label: string; value: string; hint: string; icon: LucideIcon; color: string }[] = [
    { label: "Нийт тест",   value: `${formatNumber(m.totalQuizzes)} ш`, hint: cfg.title,          icon: GraduationCap, color: "text-sky-500" },
    { label: "Оролдлого",   value: `${formatNumber(m.attempts)} ш`,     hint: "Дуусгасан",         icon: cfg.icon,      color: "text-indigo-500" },
    { label: "Оролцсон хүн", value: `${formatNumber(m.takers)} хүн`,    hint: "Ялгаатай ажилтан",  icon: Users,         color: "text-violet-500" },
  ];
  if (cfg.showPass) {
    cards.push(
      { label: cfg.passLabel, value: `${formatNumber(m.passedCount)} ш`, hint: "Оролдлого", icon: CheckCircle2, color: "text-green-500" },
      { label: cfg.failLabel, value: `${formatNumber(m.failedCount)} ш`, hint: "Оролдлого", icon: XCircle,      color: "text-red-500" },
    );
  }
  cards.push({
    label: "Дундаж оноо",
    value: m.avgScorePct === null ? "—" : `${formatNumber(m.avgScorePct)}%`,
    hint:  "Дундаж хувь",
    icon:  Percent,
    color: "text-amber-500",
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-foreground">{cfg.title}</h2>
        <p className="text-xs text-muted-foreground">{cfg.subtitle}</p>
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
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

      {/* By quiz */}
      <ByQuizTable rows={data.byQuiz} showPass={cfg.showPass} passLabel={cfg.passLabel} />

      {/* Category chart */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Ангилалаар гүйцэтгэл</h3>
        <p className="mb-4 text-xs text-muted-foreground">Ангилал тус бүрийн зөв хариултын хувь.</p>
        <QuizCategoryChart data={data.categories} />
      </div>

      {/* By employee — org/unit scope only */}
      {!isSelf && (
        <ByEmployeeTable rows={data.byEmployee} showPass={cfg.showPass} passLabel={cfg.passLabel} />
      )}
    </div>
  );
}

function ByQuizTable({ rows, showPass, passLabel }: { rows: QuizStandardQuizRow[]; showPass: boolean; passLabel: string }) {
  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground">Тест тус бүрээр</h3>
      </div>
      {rows.length === 0 ? (
        <div className="p-6">
          <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд өгсөн тест алга." />
        </div>
      ) : (
        <>
          {/* Mobile: карт (<md) */}
          <div className="md:hidden divide-y divide-border">
            {rows.map((r) => (
              <div key={r.quizId} className="p-4">
                <p className="text-sm font-semibold text-foreground">{r.title}</p>
                <div className="mt-2 border-t border-border pt-1">
                  <DataCardField label="Өгсөн хүн">{formatNumber(r.takerCount)}</DataCardField>
                  <DataCardField label="Оролдлого">{formatNumber(r.attemptCount)}</DataCardField>
                  {showPass && <DataCardField label={passLabel}>{formatNumber(r.passedCount)}</DataCardField>}
                  <DataCardField label="Дундаж %">{renderPct(r.avgScorePct)}</DataCardField>
                </div>
              </div>
            ))}
          </div>

          {/* Хүснэгт (md-с дээш) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-6 py-3 font-medium">Тест</th>
                  <th className="px-4 py-3 font-medium text-right">Өгсөн хүн</th>
                  <th className="px-4 py-3 font-medium text-right">Оролдлого</th>
                  {showPass && <th className="px-4 py-3 font-medium text-right">{passLabel}</th>}
                  <th className="px-6 py-3 font-medium text-right">Дундаж %</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.quizId} className="border-b border-border/50 last:border-0">
                    <td className="px-6 py-3 text-foreground">{r.title}</td>
                    <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.takerCount)}</td>
                    <td className="px-4 py-3 text-right text-muted-foreground">{formatNumber(r.attemptCount)}</td>
                    {showPass && <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.passedCount)}</td>}
                    <td className="px-6 py-3 text-right">{renderPct(r.avgScorePct)}</td>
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

function ByEmployeeTable({ rows, showPass, passLabel }: { rows: QuizStandardEmployeeRow[]; showPass: boolean; passLabel: string }) {
  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground">Ажилтнаар</h3>
      </div>
      {rows.length === 0 ? (
        <div className="p-6">
          <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд тест өгсөн ажилтан алга." />
        </div>
      ) : (
        <>
          {/* Mobile: карт (<md) */}
          <div className="md:hidden divide-y divide-border">
            {rows.map((r) => (
              <div key={r.userId} className="p-4">
                <p className="text-sm font-semibold text-foreground">{r.lastName} {r.firstName}</p>
                <div className="mt-2 border-t border-border pt-1">
                  <DataCardField label="Тест">{formatNumber(r.quizCount)}</DataCardField>
                  <DataCardField label="Оролдлого">{formatNumber(r.attemptCount)}</DataCardField>
                  {showPass && <DataCardField label={passLabel}>{formatNumber(r.passedCount)}</DataCardField>}
                  <DataCardField label="Дундаж %">{renderPct(r.avgScorePct)}</DataCardField>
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
                  <th className="px-4 py-3 font-medium text-right">Тест</th>
                  <th className="px-4 py-3 font-medium text-right">Оролдлого</th>
                  {showPass && <th className="px-4 py-3 font-medium text-right">{passLabel}</th>}
                  <th className="px-6 py-3 font-medium text-right">Дундаж %</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.userId} className="border-b border-border/50 last:border-0">
                    <td className="px-6 py-3 text-foreground">{r.lastName} {r.firstName}</td>
                    <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.quizCount)}</td>
                    <td className="px-4 py-3 text-right text-muted-foreground">{formatNumber(r.attemptCount)}</td>
                    {showPass && <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.passedCount)}</td>}
                    <td className="px-6 py-3 text-right">{renderPct(r.avgScorePct)}</td>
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
