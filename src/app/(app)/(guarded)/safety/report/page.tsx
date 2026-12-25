import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { PeriodLinks } from "@/components/shared/PeriodLinks";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { parseReportQuery } from "@/lib/petitions/report-query";
import { getSafetySummary, safetyYears } from "@/lib/safety/core";
import { getInspectionSummary } from "@/lib/safety/inspections";
import type { SafetyTotals } from "@/lib/safety/summary";
import { resolveSafetyAccess } from "@/lib/safety/scope";
import { toRoman } from "@/lib/utils/format";

const COLUMNS: [string, keyof SafetyTotals][] = [
  ["Нийт", "total"], ["Нээлттэй", "active"], ["Хаагдсан", "closed"], ["Осол, хурц хордлого", "accidents"], ["Өндөр, маш өндөр эрсдэлтэй", "serious"], ["Үндэслэлгүй", "rejected"],
];

export default async function SafetySummaryPage({ searchParams }: { searchParams: Promise<{ year?: string; quarter?: string }> }) {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const { year, quarter, from, to } = parseReportQuery(await searchParams);
  const who = { orgId, userId: session.user.id, access: await resolveSafetyAccess(session.user.id, orgId), from, to };
  const s = await getSafetySummary(who);
  if (!s) redirect("/forbidden");
  const ins = await getInspectionSummary(who);
  const percent = (n: number | null) => (n === null ? "—" : `${n}%`);
  const years = await safetyYears(orgId);
  const href = (y: number, q?: number) => `/safety/report?year=${y}${q ? `&quarter=${q}` : ""}`;
  const tiles: [string, React.ReactNode][] = [
    ["Осол, хордлогогүй хоног", s.daysSinceAccident ?? "—"], ...COLUMNS.map(([label, key]): [string, React.ReactNode] => [label, s.totals[key]]),
  ];
  const actions: [string, number][] = [["Хийж буй", s.actions.open], ["Хугацаа хэтэрсэн", s.actions.overdue], ["Шалгалт хүлээж буй", s.actions.waiting]];

  return (
    <div className="space-y-6">
      <PageHeader title="Зөрчил, осол, үзлэгийн тайлан" description={`${from} – ${to} хооронд болсон явдал, хийсэн үзлэг. Мэдээлсэн хүн, осолдогчийн мэдээлэл орохгүй.`}
        breadcrumbs={[{ label: "Зөрчил, осол", href: "/safety" }, { label: "Тайлан" }]}
        actions={
          <a href={`/api/safety/export?year=${year}${quarter ? `&quarter=${quarter}` : ""}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-muted">
            <Download className="size-4" /> Excel
          </a>
        } />
      <div className="flex flex-wrap gap-4">
        <PeriodLinks label="Он" items={years.map((y) => ({ href: href(y), text: `${y}`, active: y === year }))} />
        <PeriodLinks label="Улирал" items={[undefined, 1, 2, 3, 4].map((q) => ({ href: href(year, q), text: q ? `${toRoman(q)} улирал` : "Бүтэн жил", active: q === quarter }))} />
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7" data-testid="safety-totals">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <section aria-labelledby="safety-open-h" className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 id="safety-open-h" className="font-medium">Дуусаагүй залруулах арга хэмжээ (бүх хугацааны)</h2>
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          {actions.map(([label, n]) => <div key={label} className="flex items-baseline gap-2"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-semibold">{n}</dd></div>)}
        </dl>
      </section>
      {s.reports.length > 0 && s.groups.map((g) => (
        <section key={g.title} aria-label={g.title} tabIndex={0} className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="border-b border-border bg-muted/50 text-left text-xs text-muted-foreground">
              <tr><th scope="col" className="px-4 py-2.5 font-medium">{g.title}</th>{COLUMNS.map(([label]) => <th key={label} scope="col" className="px-3 py-2.5 text-right font-medium">{label}</th>)}</tr>
            </thead>
            <tbody>
              {g.rows.map((row) => (
                <tr key={row.label} className="border-b border-border last:border-0">
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">{row.label}</th>
                  {COLUMNS.map(([label, key]) => <td key={label} className="px-3 py-2.5 text-right tabular-nums">{row[key]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <section aria-labelledby="safety-inspections-h" className="space-y-4 rounded-xl border border-border bg-card p-5" data-testid="inspection-summary">
        <h2 id="safety-inspections-h" className="font-medium">ХАБЭА-н үзлэг</h2>
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          {([["Хийсэн үзлэг", ins.total], ["Биелэлт", percent(ins.score.percent)], ["Илэрсэн зөрчил", ins.score.no], ["Арга хэмжээ өгөөгүй зөрчил", ins.unhandled]] as const).map(([label, n]) => (
            <div key={label} className="flex items-baseline gap-2"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-semibold">{n}</dd></div>
          ))}
        </dl>
        {ins.total > 0 && ins.groups.map((g) => (
          <div key={g.title} role="region" aria-label={`Үзлэг: ${g.title}`} tabIndex={0} className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-sm">
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr><th scope="col" className="py-2 pr-3 font-medium">{g.title}</th>{["Үзлэг", "Биелэлт", "Зөрчил"].map((h) => <th key={h} scope="col" className="px-3 py-2 text-right font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.label} className="border-b border-border last:border-0">
                    <th scope="row" className="py-2 pr-3 text-left font-normal">{r.label}</th>
                    {[r.total, percent(r.score.percent), r.score.no].map((x, i) => <td key={i} className="px-3 py-2 text-right tabular-nums">{x}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </section>
    </div>
  );
}
