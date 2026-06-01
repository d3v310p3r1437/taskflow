import { cn } from "@/lib/utils";
import type { PlanFulfillmentReport } from "@/server/actions/reports";

const PERIOD_TYPE_LABEL: Record<string, string> = {
  yearly: "Жилийн",
  quarterly: "Улирлын",
  monthly: "Сарын",
};

const PLAN_STATUS_LABEL: Record<string, string> = {
  draft: "Ноорог",
  active: "Идэвхтэй",
  closed: "Хаалттай",
};

const FULFILLMENT_STATUS_LABEL: Record<string, string> = {
  draft: "Ноорог",
  submitted: "Илгээгдсэн",
  approved: "Баталгаажсан",
  rejected: "Татгалзсан",
};

function formatPeriod(plan: PlanFulfillmentReport["plan"]): string {
  const type = PERIOD_TYPE_LABEL[plan.periodType] ?? plan.periodType;
  if (plan.periodType === "quarterly" && plan.periodQuarter) {
    return `${plan.periodYear} оны ${plan.periodQuarter}-р улирал`;
  }
  if (plan.periodType === "monthly" && plan.periodMonth) {
    return `${plan.periodYear} оны ${plan.periodMonth}-р сар`;
  }
  return `${plan.periodYear} он (${type})`;
}

function fmt(n: number | null): string {
  if (n === null) return "—";
  return `${n.toFixed(1)}%`;
}

interface Props {
  report: PlanFulfillmentReport;
}

export function ReportPreviewTable({ report }: Props) {
  const { plan, items, officialPct, preliminaryPct } = report;

  // Compute depth per item for visual indentation
  const depthMap = new Map<string, number>();
  for (const item of items) {
    if (!item.parentId) {
      depthMap.set(item.id, 0);
    } else {
      depthMap.set(item.id, (depthMap.get(item.parentId) ?? 0) + 1);
    }
  }

  let rowNum = 0;

  return (
    <div className="space-y-4 print:space-y-2" id="report-print-area">
      {/* Report header */}
      <div className="rounded-xl border border-border bg-card p-5 print:rounded-none print:border-0 print:p-0">
        <h2 className="text-lg font-semibold text-foreground">
          Төлөвлөгөөний биелэлтийн тайлан
        </h2>
        <div className="mt-2 grid grid-cols-2 gap-x-8 gap-y-1 text-sm text-muted-foreground sm:grid-cols-3">
          <div>
            <span className="font-medium text-foreground">Төлөвлөгөө:</span>{" "}
            {plan.title}
          </div>
          <div>
            <span className="font-medium text-foreground">Хугацаа:</span>{" "}
            {formatPeriod(plan)}
          </div>
          {plan.orgUnitName && (
            <div>
              <span className="font-medium text-foreground">Нэгж:</span>{" "}
              {plan.orgUnitName}
            </div>
          )}
          <div>
            <span className="font-medium text-foreground">Статус:</span>{" "}
            {PLAN_STATUS_LABEL[plan.status] ?? plan.status}
          </div>
          {plan.usesWeighting && (
            <div>
              <span className="font-medium text-foreground">Жинлэлт:</span>{" "}
              Тийм
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">
          Зорилт байхгүй байна.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card print:rounded-none print:border-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-3 text-center w-10">№</th>
                <th className="px-3 py-3">Зорилтын нэр</th>
                <th className="px-3 py-3 whitespace-nowrap">Суурь түвшин</th>
                <th className="px-3 py-3 whitespace-nowrap">Зорилтот түвшин</th>
                {plan.usesWeighting && (
                  <th className="px-3 py-3 text-center whitespace-nowrap">Жин %</th>
                )}
                <th className="px-3 py-3 text-center whitespace-nowrap">Биелэлт %</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">Биелэлт статус</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">Өөрийн үнэлгээ</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">Удирдлагын үнэлгээ</th>
                <th className="px-3 py-3 whitespace-nowrap">Хариуцагч</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => {
                rowNum += 1;
                const depth = depthMap.get(item.id) ?? 0;
                const isParent = items.some((i) => i.parentId === item.id);
                const responsible = [
                  item.ownerName,
                  ...item.collaboratorNames,
                ]
                  .filter(Boolean)
                  .join(", ");

                return (
                  <tr
                    key={item.id}
                    className={cn(
                      "transition-colors hover:bg-muted/30",
                      isParent && "bg-muted/20 font-medium"
                    )}
                  >
                    <td className="px-3 py-2.5 text-center text-muted-foreground">
                      {rowNum}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        style={{ paddingLeft: `${depth * 16}px` }}
                        className="block"
                      >
                        {item.title}
                        {item.targetValue && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            ({parseFloat(item.targetValue).toLocaleString("mn-MN")}
                            {item.unitOfMeasure ? ` ${item.unitOfMeasure}` : ""})
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground max-w-[140px]">
                      <span className="block truncate" title={item.baseline ?? ""}>
                        {item.baseline || "—"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground max-w-[140px]">
                      <span
                        className="block truncate"
                        title={item.targetDescription ?? ""}
                      >
                        {item.targetDescription || "—"}
                      </span>
                    </td>
                    {plan.usesWeighting && (
                      <td className="px-3 py-2.5 text-center text-muted-foreground">
                        {parseFloat(item.weight).toFixed(1)}%
                      </td>
                    )}
                    <td className="px-3 py-2.5 text-center font-medium">
                      {item.fulfillmentPct !== null ? (
                        <span
                          className={cn(
                            item.fulfillmentPct >= 80
                              ? "text-green-600"
                              : item.fulfillmentPct >= 50
                              ? "text-yellow-600"
                              : "text-destructive"
                          )}
                        >
                          {item.fulfillmentPct.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center text-xs text-muted-foreground">
                      {item.fulfillmentStatus
                        ? FULFILLMENT_STATUS_LABEL[item.fulfillmentStatus]
                        : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {item.selfEvalPct !== null ? (
                        <span className="font-medium text-foreground">
                          {item.selfEvalPct.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {item.managerEvalPct !== null ? (
                        <span className="font-medium text-foreground">
                          {item.managerEvalPct.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground max-w-[160px]">
                      <span className="block truncate" title={responsible}>
                        {responsible || "—"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/40 font-semibold text-foreground">
                <td />
                <td colSpan={plan.usesWeighting ? 4 : 3} className="px-3 py-3 text-right text-sm">
                  Нийт биелэлт:
                </td>
                <td className="px-3 py-3 text-center text-sm">
                  <span
                    className={cn(
                      officialPct >= 80
                        ? "text-green-600"
                        : officialPct >= 50
                        ? "text-yellow-600"
                        : "text-destructive"
                    )}
                  >
                    {fmt(officialPct)}
                  </span>
                  {preliminaryPct !== officialPct && (
                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                      ({fmt(preliminaryPct)} урьдч.)
                    </span>
                  )}
                </td>
                <td colSpan={4} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
