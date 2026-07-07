import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getEvaluationDashboard } from "@/server/actions/performance-evaluations";
import { EvalMetricCards } from "./_components/EvalMetricCards";
import { EvalTrendChart } from "./_components/EvalTrendChart";
import { EvalScoreDistChart } from "./_components/EvalScoreDistChart";
import { EvalPerformerTable } from "./_components/EvalPerformerTable";

export default async function EvaluationDashboardPage() {
  const result = await getEvaluationDashboard();
  if (!result.ok) redirect("/forbidden");
  const data = result.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Үнэлгээний дашбоард"
        description="Гүйцэтгэлийн үнэлгээний нэгдсэн тайлан ба статистик"
      />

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
            Дундаж эцсийн оноогоор — шилдэг ба анхаарал шаардсан ажилтнууд.
          </p>
          <EvalPerformerTable performers={data.performers} />
        </div>
      </div>
    </div>
  );
}
