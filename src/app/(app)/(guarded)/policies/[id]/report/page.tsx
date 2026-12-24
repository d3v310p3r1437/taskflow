import { notFound } from "next/navigation";
import { z } from "zod";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { ACK_STATUS_LABELS, type AckStatus } from "@/lib/policies/ack-state";
import { getPolicyReport } from "@/lib/policies/core";
import { resolvePolicyAccess } from "@/lib/policies/scope";
import { RemindButton } from "../../_components/PolicyActions";
import { ReportTable } from "../../_components/ReportTable";

const SHOWN: AckStatus[] = ["acked", "pending", "overdue", "on_leave"];

export default async function PolicyReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  if (!z.string().uuid().safeParse(id).success) notFound();
  const orgId = await getSessionOrgId();
  const access = await resolvePolicyAccess(session.user.id, orgId);
  const r = await getPolicyReport({ orgId, report: access.report }, id);
  if (!r) notFound();
  return (
    <div className="space-y-6">
      <PageHeader title="Танилцсан тайлан" description={`${r.title}${r.versionNo ? ` · ${r.versionNo}-р хувилбар` : ""}`}
        breadcrumbs={[{ label: "Дүрэм, журам", href: "/policies?tab=manage" }, access.manage ? { label: r.title, href: `/policies/${id}` } : { label: r.title }, { label: "Тайлан" }]}
        actions={
          <div className="flex flex-wrap gap-2">
            {access.manage && r.status === "active" && <RemindButton id={id} count={r.rows.filter((x) => (x.status === "pending" || x.status === "overdue") && x.userId !== session.user.id).length} />}
            <a href={`/api/policies/export?id=${id}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-muted"><Download className="size-4" /> Excel</a>
          </div>
        } />
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="policy-totals">
        {SHOWN.map((s) => (
          <div key={s} className="rounded-xl border border-border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{ACK_STATUS_LABELS[s]}</dt>
            <dd className="mt-1 text-2xl font-semibold">{r.totals[s]}</dd>
          </div>
        ))}
      </dl>
      <ReportTable rows={r.rows} />
    </div>
  );
}
