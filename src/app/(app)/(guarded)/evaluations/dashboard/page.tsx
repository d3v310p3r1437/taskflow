import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getEvaluationDashboard } from "@/server/actions/performance-evaluations";
import { EvalMetricCards } from "./_components/EvalMetricCards";
import { EvalTrendChart } from "./_components/EvalTrendChart";
import { EvalScoreDistChart } from "./_components/EvalScoreDistChart";
import { EvalPerformerTable } from "./_components/EvalPerformerTable";

export default async function EvaluationDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const { year: yearParam } = await searchParams;
  const parsedYear = yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : undefined;
  const result = await getEvaluationDashboard({ year: parsedYear });
  if (!result.ok) redirect("/forbidden");
  const data = result.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Үнэлгээний дашбоард"
        description="Гүйцэтгэлийн үнэлгээний нэгдсэн тайлан ба статистик"
      />

      {data.years.length > 0 && (
        <nav aria-label="Он сонгох" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Он:</span>
          {data.years.map((y) => (
            <Link
              key={y}
              href={`/evaluations/dashboard?year=${y}`}
              aria-current={y === data.year ? "page" : undefined}
              className={`rounded-md border px-3 py-1 transition-colors ${
                y === data.year
                  ? "border-primary bg-primary/10 font-semibold text-primary"
                  : "border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              {y}
            </Link>
          ))}
        </nav>
      )}

      <EvalMetricCards data={data} />

      {/* Чиг хандлага */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Оноо чиг хандлага</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          Мөчлөг тус бүрийн дундаж эцсийн оноо ба өөрийн оноо (зуутын систем).
        </p>
        <EvalTrendChart trend={data.trend} />
      </div>

      {/* Тархалт ба топ ажилтнууд */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Оноо тархалт</h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Дууссан үнэлгээнүүдийн эцсийн оноо ангиллаар.
          </p>
          <EvalScoreDistChart scoreDistribution={data.scoreDistribution} />
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Ажилтнуудын гүйцэтгэл</h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Сонгосон оны дундаж эцсийн оноогоор: шилдэг (≥90) ба анхаарал шаардсан (&lt;60).
          </p>
          <EvalPerformerTable performers={data.performers} />
        </div>
      </div>
    </div>
  );
}
