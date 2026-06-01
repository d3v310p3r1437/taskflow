"use client";

import { useRouter } from "next/navigation";
import type { PlanOption } from "@/server/actions/composite-evaluations";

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

function planLabel(p: PlanOption): string {
  const period = PERIOD_LABEL[p.periodType] ?? p.periodType;
  let suffix = `${p.periodYear}`;
  if (p.periodType === "quarterly" && p.periodQuarter) suffix += ` — ${p.periodQuarter}-р улирал`;
  if (p.periodType === "monthly" && p.periodMonth) suffix += ` — ${p.periodMonth}-р сар`;
  const unit = p.orgUnitName ? ` [${p.orgUnitName}]` : "";
  const status = STATUS_LABEL[p.status] ?? p.status;
  return `${period} ${suffix}${unit} (${status}) — ${p.title}`;
}

interface Props {
  plans: PlanOption[];
  selectedId?: string;
}

export function PlanFilter({ plans, selectedId }: Props) {
  const router = useRouter();

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="eval-plan-select" className="text-sm font-medium text-foreground">
        Төлөвлөгөө сонгох
      </label>
      <select
        id="eval-plan-select"
        value={selectedId ?? ""}
        onChange={(e) => {
          const val = e.target.value;
          if (val) router.push(`/evaluations?planId=${val}`);
          else router.push("/evaluations");
        }}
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
