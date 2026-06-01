import { Award } from "lucide-react";
import { guard, requirePermission } from "@/lib/rbac";
import {
  getEvaluablePlans,
  getCompositeEvaluations,
} from "@/server/actions/composite-evaluations";
import { PlanFilter } from "./_components/PlanFilter";
import { CompositeTable } from "./_components/CompositeTable";

interface Props {
  searchParams: Promise<{ planId?: string }>;
}

export default async function EvaluationsPage({ searchParams }: Props) {
  await guard(requirePermission("evaluations:list"));

  const { planId } = await searchParams;
  const [planList, result] = await Promise.all([
    getEvaluablePlans(),
    planId ? getCompositeEvaluations(planId) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Нийлмэл үнэлгээ</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Хэрэглэгч бүрийн нийлмэл оноо болон үсгэн үнэлгээ
        </p>
      </div>

      {/* Plan selector */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="min-w-[240px] max-w-sm">
          <PlanFilter plans={planList} selectedId={planId} />
        </div>
      </div>

      {/* Content */}
      {result ? (
        <>
          {result.planTitle && (
            <p className="text-sm text-muted-foreground">
              Төлөвлөгөө: <span className="font-medium text-foreground">{result.planTitle}</span>
            </p>
          )}
          <CompositeTable result={result} />
        </>
      ) : planId ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Өгөгдөл олдсонгүй эсвэл та энэ төлөвлөгөөнд хандах эрхгүй байна.
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card p-10 flex flex-col items-center gap-3 text-center text-muted-foreground">
          <Award className="h-10 w-10 opacity-40" />
          <p className="text-sm">
            Нийлмэл үнэлгээ харахын тулд дээрх жагсаалтаас төлөвлөгөө сонгоно уу.
          </p>
        </div>
      )}
    </div>
  );
}
