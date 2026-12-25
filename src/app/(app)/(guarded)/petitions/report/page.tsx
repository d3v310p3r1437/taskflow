import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { getPetitionReport, petitionYears } from "@/lib/petitions/core";
import { parseReportQuery } from "@/lib/petitions/report-query";
import type { ReportTotals } from "@/lib/petitions/report";
import { resolvePetitionAccess } from "@/lib/petitions/scope";
import { toRoman } from "@/lib/utils/format";
import { PeriodLinks } from "@/components/shared/PeriodLinks";

const percent = (t: ReportTotals) => (t.onTimePercent === null ? "—" : `${t.onTimePercent}%`);
const days = (t: ReportTotals) => t.averageDays ?? "—";
const COLUMNS: [string, (t: ReportTotals) => React.ReactNode][] = [
  ["Нийт", (t) => t.total], ["Шийдвэрлэж буй", (t) => t.open], ["Хугацаа хэтэрсэн", (t) => t.overdue], ["Хариу өгсөн", (t) => t.answered],
  ["Хамаарахгүй", (t) => t.rejected], ["Хугацаандаа", percent], ["Дундаж хоног", days],
];

export default async function PetitionReportPage({ searchParams }: { searchParams: Promise<{ year?: string; quarter?: string }> }) {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const { year, quarter, from, to } = parseReportQuery(await searchParams);
  const access = await resolvePetitionAccess(session.user.id, orgId);
  const report = await getPetitionReport({ orgId, userId: session.user.id, access, from, to });
  if (!report) redirect("/forbidden");
  const years = await petitionYears(orgId);
  const href = (y: number, q?: number) => `/petitions/report?year=${y}${q ? `&quarter=${q}` : ""}`;

  return (
    <div className="space-y-6">
      <PageHeader title="Өргөдлийн тайлан" description={`${from} – ${to} хооронд ирсэн өргөдөл. Иргэний мэдээлэл орохгүй.`}
        breadcrumbs={[{ label: "Өргөдөл, гомдол", href: "/petitions" }, { label: "Тайлан" }]}
        actions={
          <a href={`/api/petitions/export?year=${year}${quarter ? `&quarter=${quarter}` : ""}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-muted">
            <Download className="size-4" /> Excel
          </a>
        } />
      <div className="flex flex-wrap gap-4">
        <PeriodLinks label="Он" items={years.map((y) => ({ href: href(y), text: `${y}`, active: y === year }))} />
        <PeriodLinks label="Улирал" items={[undefined, 1, 2, 3, 4].map((q) => ({ href: href(year, q), text: q ? `${toRoman(q)} улирал` : "Бүтэн жил", active: q === quarter }))} />
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7" data-testid="petition-totals">
        {COLUMNS.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold">{value(report.totals)}</dd>
          </div>
        ))}
      </dl>
      {report.totals.total > 0 && report.groups.map((g) => (
        <section key={g.title} aria-label={g.title} tabIndex={0} className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="border-b border-border bg-muted/50 text-left text-xs text-muted-foreground">
              <tr><th scope="col" className="px-4 py-2.5 font-medium">{g.title}</th>{COLUMNS.map(([label]) => <th key={label} scope="col" className="px-3 py-2.5 text-right font-medium">{label}</th>)}</tr>
            </thead>
            <tbody>
              {g.rows.map((r) => (
                <tr key={r.label} className="border-b border-border last:border-0">
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">{r.label}</th>
                  {COLUMNS.map(([label, value]) => <td key={label} className="px-3 py-2.5 text-right tabular-nums">{value(r)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
