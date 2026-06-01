"use client";

import { useRouter } from "next/navigation";
import type { ReportPlanOption } from "@/server/actions/reports";

const PERIOD_LABEL: Record<string, string> = {
  yearly: "Жилийн",
  quarterly: "Улирлын",
  monthly: "Сарын",
};

const STATUS_LABEL: Record<string, string> = {
  draft: "Ноорог",
  active: "Идэвхтэй",
  closed: "Хаалттай",
};

function planLabel(p: ReportPlanOption): string {
  const period = PERIOD_LABEL[p.periodType] ?? p.periodType;
  let suffix = `${p.periodYear}`;
  if (p.periodType === "quarterly" && p.periodQuarter) suffix += ` — ${p.periodQuarter}-р улирал`;
  if (p.periodType === "monthly" && p.periodMonth) suffix += ` — ${p.periodMonth}-р сар`;
  const unit = p.orgUnitName ? ` [${p.orgUnitName}]` : "";
  const status = STATUS_LABEL[p.status] ?? p.status;
  return `${period} ${suffix}${unit} (${status}) — ${p.title}`;
}

interface Props {
  plans: ReportPlanOption[];
  selectedId: string | undefined;
}

export function ReportPlanSelector({ plans, selectedId }: Props) {
  const router = useRouter();

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const val = e.target.value;
    if (val) router.push(`/reports?planId=${val}`);
    else router.push("/reports");
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="plan-select" className="text-sm font-medium text-foreground">
        Төлөвлөгөө сонгох
      </label>
      <select
        id="plan-select"
        value={selectedId ?? ""}
        onChange={handleChange}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="">— Сонгоно уу —</option>
        {plans.map((p) => (
          <option key={p.id} value={p.id}>
            {planLabel(p)}
          </option>
        ))}
      </select>
    </div>
  );
}
