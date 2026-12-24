import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { FileText } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { needsAck } from "@/lib/policies/ack-state";
import { getPolicyCore, type PolicyVersionView } from "@/lib/policies/core";
import { resolvePolicyAccess } from "@/lib/policies/scope";
import { AckBadge, PolicyStatusBadge } from "../_components/badges";
import { AckPanel, ManagerButtons } from "../_components/PolicyActions";

const linkClass = "inline-flex h-10 items-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-muted";

function Version({ v, heading }: { v: PolicyVersionView; heading: string }) {
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5" aria-label={heading}>
      <div>
        <h2 className="font-medium">{heading}</h2>
        <p className="text-xs text-muted-foreground">Хүчинтэй болох өдөр: {v.effectiveDate}{v.publishedAt && ` · Нийтэлсэн: ${v.publisherName ?? "—"}, ${v.publishedAt}`}</p>
      </div>
      {v.changeNote && <p className="whitespace-pre-wrap break-words rounded-md bg-info-subtle px-3 py-2 text-sm text-info-emphasis">Өөрчлөлт: {v.changeNote}</p>}
      {v.fileName && (
        <a href={`/api/policies/versions/${v.id}/file`} className="inline-flex max-w-full items-center gap-2 text-sm text-primary hover:underline">
          <FileText className="h-4 w-4 shrink-0" /><span className="truncate">{v.fileName}</span>
        </a>
      )}
      {v.body && <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">{v.body}</div>}
    </section>
  );
}

export default async function PolicyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  if (!z.string().uuid().safeParse(id).success) notFound();
  const orgId = await getSessionOrgId();
  const access = await resolvePolicyAccess(session.user.id, orgId);
  const p = await getPolicyCore({ orgId, userId: session.user.id, access }, id);
  if (!p) notFound(); // also for a policy that does not concern the viewer
  const open = p.mine !== null && needsAck(p.mine.status);

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={p.title} description={[p.code, p.category].filter(Boolean).join(" · ") || undefined}
        breadcrumbs={[{ label: "Дүрэм, журам", href: "/policies" }, { label: p.title }]}
        actions={<span className="inline-flex flex-wrap gap-1">{access.manage && <PolicyStatusBadge status={p.status} />}{p.mine && <AckBadge status={p.mine.status} />}</span>} />
      {(access.manage || access.report === "all") && p.status !== "archived" && (
        <div className="flex flex-wrap gap-2" data-testid="policy-manage">
          {access.manage && <ManagerButtons id={id} canPublish={p.draft !== null} />}
          {access.manage && <Link href={`/policies/${id}/edit?part=version`} className={linkClass}>{p.draft ? "Ноорог засах" : "Шинэ хувилбар"}</Link>}
          {access.manage && <Link href={`/policies/${id}/edit`} className={linkClass}>Мэдээлэл, хамрах хүрээ</Link>}
          {p.status === "active" && <Link href={`/policies/${id}/report`} className={linkClass}>Танилцсан тайлан</Link>}
        </div>
      )}
      {p.draft && <Version v={p.draft} heading={`Ноорог — ${p.draft.versionNo}-р хувилбар`} />}
      {p.upcoming && <Version v={p.upcoming} heading={`Удахгүй мөрдөх — ${p.upcoming.versionNo}-р хувилбар`} />}
      {p.current && <Version v={p.current} heading={`${p.status === "archived" ? "Сүүлд мөрдсөн" : "Мөрдөж буй"} — ${p.current.versionNo}-р хувилбар`} />}
      {open && p.current && <AckPanel policyId={id} versionId={p.current.id} dueDate={p.mine!.dueDate} overdue={p.mine!.status === "overdue"} />}
      {p.current?.ackedAt && <p className="text-sm text-success-emphasis" data-testid="policy-acked">Та {p.current.ackedAt}-д танилцсанаа баталгаажуулсан.</p>}
      {p.history.length > 1 && (
        <section aria-labelledby="policy-history-h" className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 id="policy-history-h" className="font-medium">Хувилбарын түүх</h2>
          <ul className="space-y-3">
            {p.history.map((h) => (
              <li key={h.id} className="text-sm">
                <details>
                  <summary className="cursor-pointer">{h.versionNo}-р хувилбар · {h.effectiveDate}{h.ackedAt && ` · Танилцсан ${h.ackedAt}`}</summary>
                  <div className="mt-2 space-y-2 border-l-2 border-border pl-3 text-muted-foreground">
                    {h.changeNote && <p className="whitespace-pre-wrap break-words">Өөрчлөлт: {h.changeNote}</p>}
                    {h.fileName && <a href={`/api/policies/versions/${h.id}/file`} className="break-all text-primary hover:underline">{h.fileName}</a>}
                    {h.body && <p className="whitespace-pre-wrap break-words">{h.body}</p>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
