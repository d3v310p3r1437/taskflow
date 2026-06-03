import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, CalendarDays, Building2, Scale } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/shared";
import { formatDate } from "@/lib/utils";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { StatusActions } from "@/app/(app)/plans/_components";
import { PlanItemTree, PlanCompletionBar, DeletePlanButton } from "./_components";
import { getPlanById } from "@/server/actions/plans";
import { getPlanItems, getPlanOrgUsers } from "@/server/actions/plan-items";
import {
  getFulfillmentsByPlan,
  getPlanCompletion,
} from "@/server/actions/fulfillments";
import { getEvaluationsByPlanForDisplay } from "@/server/actions/evaluations";
import { guard, getMyPermissions, requireSession } from "@/lib/rbac";

interface Props {
  params: Promise<{ id: string }>;
}

const PERIOD_LABEL: Record<string, string> = {
  yearly:    "Жилийн",
  quarterly: "Улирлын",
  monthly:   "Сарын",
};

const PLAN_STATUS_MAP: Record<string, { variant: "neutral" | "info" | "success" | "warning" | "danger"; label: string }> = {
  draft:  { variant: "neutral", label: "Ноорог" },
  active: { variant: "success", label: "Идэвхтэй" },
  closed: { variant: "neutral", label: "Хаагдсан" },
};

function periodDisplay(plan: {
  periodType: string;
  periodYear: number;
  periodQuarter: number | null;
  periodMonth: number | null;
}) {
  if (plan.periodType === "yearly") return `${plan.periodYear} он`;
  if (plan.periodType === "quarterly" && plan.periodQuarter)
    return `${plan.periodYear} он, ${plan.periodQuarter}-р улирал`;
  if (plan.periodType === "monthly" && plan.periodMonth)
    return `${plan.periodYear} он, ${plan.periodMonth}-р сар`;
  return String(plan.periodYear);
}

export default async function PlanDetailPage({ params }: Props) {
  const { id } = await params;

  const session = await requireSession();
  const currentUserId = session.user.id;

  const [plan, items, orgUsers, perms, fulfillmentsResult, completion, evaluationsResult] =
    await Promise.all([
      guard(getPlanById(id)),
      guard(getPlanItems(id)),
      guard(getPlanOrgUsers(id)),
      getMyPermissions(),
      getFulfillmentsByPlan(id).catch(() => new Map()),
      getPlanCompletion(id).catch(() => null),
      getEvaluationsByPlanForDisplay(id).catch(() => new Map()),
    ]);

  if (!plan || !items || !orgUsers) notFound();

  const statusInfo = PLAN_STATUS_MAP[plan.status] ?? PLAN_STATUS_MAP.draft;
  const hasPerm = (key: string) => perms.includes("*") || perms.includes(key);

  const canFulfill = hasPerm("fulfillments:create") || hasPerm("fulfillments:submit");
  const canApprove = hasPerm("fulfillments:approve");
  const canEvaluate = hasPerm("evaluations:create") || hasPerm("evaluations:update");
  const canFinalize = hasPerm("evaluations:finalize");
  const showCompletion =
    plan.status !== "draft" &&
    items.length > 0 &&
    completion !== null &&
    (completion.approvedCount > 0 || completion.submittedCount > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={plan.title}
        breadcrumbs={[
          { label: "Төлөвлөгөөнүүд", href: "/plans" },
          { label: plan.title },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <DeletePlanButton planId={id} planTitle={plan.title} />
            <PermissionGate permission="plans:update">
              <Link
                href={`/plans/${id}/edit`}
                className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
              >
                <Pencil className="h-4 w-4" />
                Засах
              </Link>
            </PermissionGate>
            <StatusActions planId={id} currentStatus={plan.status} />
          </div>
        }
      />

      {/* Plan meta card */}
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="h-4 w-4" />
            {PERIOD_LABEL[plan.periodType] ?? plan.periodType} · {periodDisplay(plan)}
          </span>
          {plan.startDate && plan.endDate && (
            <span>
              {formatDate(plan.startDate)} —{" "}
              {formatDate(plan.endDate)}
            </span>
          )}
          {plan.usesWeighting && (
            <span className="flex items-center gap-1.5">
              <Scale className="h-4 w-4" />
              Жин ашигладаг
            </span>
          )}
          <StatusBadge variant={statusInfo.variant} label={statusInfo.label} dot />
        </div>
        {plan.description && (
          <p className="mt-3 text-sm text-foreground/80">{plan.description}</p>
        )}
      </div>

      {/* Activation hint when usesWeighting and draft */}
      {plan.status === "draft" && plan.usesWeighting && items.length > 0 && (
        <ActivationHint items={items} />
      )}

      {/* Plan completion bar */}
      {showCompletion && completion && (
        <PlanCompletionBar
          completion={completion}
          usesWeighting={plan.usesWeighting}
        />
      )}

      {/* Plan items section */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Зорилтууд</h2>
        <PlanItemTree
          items={items}
          planId={id}
          usesWeighting={plan.usesWeighting}
          planStatus={plan.status}
          orgUsers={orgUsers}
          canCreate={hasPerm("plan-items:create")}
          canUpdate={hasPerm("plan-items:update")}
          canDelete={hasPerm("plan-items:delete")}
          canFulfill={canFulfill}
          canApprove={canApprove}
          canEvaluate={canEvaluate}
          canFinalize={canFinalize}
          currentUserId={currentUserId}
          fulfillmentMap={fulfillmentsResult}
          evaluationMap={evaluationsResult}
          planEndDate={plan.endDate}
        />
      </section>
    </div>
  );
}

function ActivationHint({ items }: { items: { parentId: string | null; weight: string }[] }) {
  const groups: Record<string, number> = {};
  for (const item of items) {
    const key = item.parentId ?? "__root__";
    groups[key] = (groups[key] ?? 0) + parseFloat(item.weight ?? "0");
  }
  const allOk = Object.values(groups).every((sum) => Math.abs(sum - 100) < 0.01);
  if (allOk) return null;

  return (
    <div className="flex items-start gap-3 rounded-lg border border-[hsl(38_95%_50%/0.4)] bg-[hsl(38_95%_92%)] p-3 dark:bg-[hsl(38_40%_18%)] text-sm text-[hsl(32_95%_35%)] dark:text-[hsl(38_80%_60%)]">
      <Scale className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        Идэвхжүүлэхийн тулд бүх түвшний зорилтуудын жингийн нийлбэр 100% байх ёстой.
        Одоогоор зарим бүлгийн нийлбэр 100% биш байна.
      </span>
    </div>
  );
}
