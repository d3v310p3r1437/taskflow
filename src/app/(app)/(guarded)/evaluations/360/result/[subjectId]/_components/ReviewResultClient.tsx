"use client";

import Link from "next/link";
import {
  ArrowLeft, EyeOff, ThumbsUp, Lightbulb, ShieldCheck, Info,
} from "lucide-react";
import { REVIEW_RELATIONSHIP_LABELS, REVIEW_CYCLE_STATUS_LABELS } from "@/db/schema/review360";
import { formatDate } from "@/lib/utils/format";
import type { ReviewResultData, ReviewCompetencyResult } from "@/server/actions/review-report";
import { ReviewGroupedBarChart, type ReviewChartSeries } from "./ReviewGroupedBarChart";

interface Props {
  data: ReviewResultData;
}

// Бүлгийн өнгө (chart + шошго). self/manager нээлттэй, peer/report нууц.
const GROUP_COLORS = {
  self:    "#6366f1",
  manager: "#10b981",
  peer:    "#f59e0b",
  report:  "#8b5cf6",
} as const;

export function ReviewResultClient({ data }: Props) {
  // Аль бүлэг хаана ч гарч байгааг тодорхойлж chart series + баганыг зохион байгуулна.
  const anySelf    = data.competencies.some((c) => c.self != null);
  const anyManager = data.competencies.some((c) => c.manager.avg != null);
  const anyPeer    = data.competencies.some((c) => c.peer.avg != null);
  const anyReport  = data.competencies.some((c) => c.report.avg != null);

  const series: ReviewChartSeries[] = [];
  if (anySelf)    series.push({ key: "self",    label: REVIEW_RELATIONSHIP_LABELS.self,    color: GROUP_COLORS.self });
  if (anyManager) series.push({ key: "manager", label: REVIEW_RELATIONSHIP_LABELS.manager, color: GROUP_COLORS.manager });
  if (anyPeer)    series.push({ key: "peer",    label: REVIEW_RELATIONSHIP_LABELS.peer,    color: GROUP_COLORS.peer });
  if (anyReport)  series.push({ key: "report",  label: REVIEW_RELATIONSHIP_LABELS.report,  color: GROUP_COLORS.report });

  const chartData = data.competencies.map((c) => ({
    name:    c.name,
    self:    c.self,
    manager: c.manager.avg,
    peer:    c.peer.avg,
    report:  c.report.avg,
  }));

  const hasAnyScore = series.length > 0;

  return (
    <div className="space-y-6">
      <Link href={data.isSelfView ? "/evaluations/360/my" : "/evaluations/360"} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> 360° мөчлөгүүд
      </Link>

      {/* Header */}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold text-foreground">{data.subjectName}</h1>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {REVIEW_CYCLE_STATUS_LABELS[data.cycleStatus]}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {data.cycleTitle} · {formatDate(data.periodStart)} – {formatDate(data.periodEnd)}
        </p>
      </div>

      {/* Anonymity тайлбар */}
      <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          Хамт олон, дэд ажилтны санал <strong className="text-foreground">нэр нууцаар</strong> нэгдсэн дунджаар харагдана.
          Бүлгийн хариулт {data.minResponses}-аас цөөн бол нэр хамгаалж харуулахгүй.
          Удирдлагын үнэлгээ нээлттэй (нэр мэдэгддэг).
        </span>
      </div>

      {/* Ахиц — self-view: зөвхөн НИЙТ (бүлгээр тоо задлахгүй). manage-view: бүлгээр. */}
      {data.isSelfView ? (
        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Үнэлэгчийн оролцоо</p>
          <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
            {data.totalSubmitted}<span className="text-sm text-muted-foreground">/{data.totalAssigned}</span>
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">үнэлэгч санал өгсөн</span>
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          {data.progress.map((p) => (
            <div key={p.relationship} className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium text-muted-foreground">{REVIEW_RELATIONSHIP_LABELS[p.relationship]}</p>
              <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                {p.submitted}<span className="text-sm text-muted-foreground">/{p.assigned}</span>
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">өгсөн</span>
              </p>
              {p.hidden && (
                <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-500 flex items-center gap-1">
                  <EyeOff className="h-3 w-3" /> Босго хүрээгүй — нуусан
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Chart */}
      {hasAnyScore ? (
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <p className="text-sm font-semibold text-foreground mb-4">Ур чадвар бүрээр бүлгийн дундаж</p>
          <ReviewGroupedBarChart data={chartData} series={series} max={data.scoreMax} />
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Одоогоор харуулах үр дүн алга (хариулт цуглаагүй эсвэл босго хүрээгүй).
        </div>
      )}

      {/* Ур чадвар бүрийн дэлгэрэнгүй + зөрүү */}
      {hasAnyScore && (
        <div className="space-y-3">
          {data.competencies.map((c) => (
            <CompetencyRow key={c.competencyId} c={c} />
          ))}
        </div>
      )}

      {/* Нээлттэй текст */}
      <TextSection data={data} />
    </div>
  );
}

function scoreText(v: number | null): string {
  return v == null ? "—" : v.toFixed(1);
}

function CompetencyRow({ c }: { c: ReviewCompetencyResult }) {
  const gapPositive = c.gap != null && c.gap > 0;
  const gapNegative = c.gap != null && c.gap < 0;

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground">{c.name}</p>
        {c.gap != null && (
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
              gapPositive
                ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
                : gapNegative
                ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400"
                : "bg-muted text-muted-foreground"
            }`}
            title="Өөрийн үнэлгээ хасах бусдын дундаж"
          >
            Зөрүү: {c.gap > 0 ? "+" : ""}{c.gap.toFixed(1)}
          </span>
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <ScoreCell label={REVIEW_RELATIONSHIP_LABELS.self}    value={scoreText(c.self)} />
        <ScoreCell label={REVIEW_RELATIONSHIP_LABELS.manager} value={scoreText(c.manager.avg)} />
        <ScoreCell label={REVIEW_RELATIONSHIP_LABELS.peer}    value={c.peer.hidden ? "🔒" : scoreText(c.peer.avg)} />
        <ScoreCell label={REVIEW_RELATIONSHIP_LABELS.report}  value={c.report.hidden ? "🔒" : scoreText(c.report.avg)} />
        <ScoreCell label="Бусад дундаж" value={scoreText(c.othersAvg)} highlight />
      </div>
    </div>
  );
}

function ScoreCell({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-lg border p-2 text-center ${highlight ? "border-primary/40 bg-primary/5" : "border-border"}`}>
      <p className="text-[10px] text-muted-foreground truncate">{label}</p>
      <p className="text-sm font-semibold text-foreground tabular-nums">{value}</p>
    </div>
  );
}

function TextSection({ data }: { data: ReviewResultData }) {
  const hasOwn = data.ownStrengths || data.ownImprovements;
  const hasOthers = data.strengths.length > 0 || data.improvements.length > 0;

  return (
    <div className="space-y-4">
      {/* Өөрийн бичсэн */}
      {hasOwn && (
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-3">
          <p className="text-sm font-semibold text-foreground">Өөрийн тэмдэглэл</p>
          {data.ownStrengths && <TextBlock icon={<ThumbsUp className="h-3.5 w-3.5" />} label="Давуу тал" items={[data.ownStrengths]} />}
          {data.ownImprovements && <TextBlock icon={<Lightbulb className="h-3.5 w-3.5" />} label="Сайжруулах тал" items={[data.ownImprovements]} />}
        </div>
      )}

      {/* Бусдын нэргүй санал */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-3">
        <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
          <EyeOff className="h-4 w-4 text-muted-foreground" /> Бусдын санал (нэр нууц)
        </p>
        {!data.textVisible ? (
          <p className="text-sm text-muted-foreground flex items-center gap-1.5">
            <Info className="h-4 w-4 shrink-0" />
            Хангалттай хариулт байхгүй тул нэр хамгаалах үүднээс харуулахгүй.
          </p>
        ) : !hasOthers ? (
          <p className="text-sm text-muted-foreground italic">Нээлттэй санал бичигдээгүй.</p>
        ) : (
          <>
            {data.strengths.length > 0 && <TextBlock icon={<ThumbsUp className="h-3.5 w-3.5" />} label="Давуу тал" items={data.strengths} />}
            {data.improvements.length > 0 && <TextBlock icon={<Lightbulb className="h-3.5 w-3.5" />} label="Сайжруулах тал" items={data.improvements} />}
          </>
        )}
      </div>
    </div>
  );
}

function TextBlock({ icon, label, items }: { icon: React.ReactNode; label: string; items: string[] }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground flex items-center gap-1 mb-1.5">{icon} {label}</p>
      <div className="space-y-1.5">
        {items.map((t, i) => (
          <div key={i} className="rounded-lg border border-border bg-muted/20 px-3 py-2">
            <p className="text-sm text-foreground whitespace-pre-wrap break-words">{t}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
