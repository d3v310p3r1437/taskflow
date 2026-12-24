import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/shared";
import { getSessionOrgId, guard, requirePermission } from "@/lib/rbac";
import { getPolicyCore } from "@/lib/policies/core";
import { resolvePolicyAccess } from "@/lib/policies/scope";
import { ubToday } from "@/lib/utils/tz";
import { policyFormOptions } from "../../_components/form-options";
import { PolicyForm } from "../../_components/PolicyForm";

/** ?part=version edits (or starts) the unpublished version; otherwise the title, audience and deadline. */
export default async function EditPolicyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ part?: string }> }) {
  const { id } = await params;
  const session = await guard(requirePermission("policy:manage"));
  if (!z.string().uuid().safeParse(id).success) notFound();
  const orgId = await getSessionOrgId();
  const p = await getPolicyCore({ orgId, userId: session.user.id, access: await resolvePolicyAccess(session.user.id, orgId) }, id);
  if (!p || p.status === "archived") notFound();
  const part = (await searchParams).part === "version" ? "version" : "info";
  // A new version starts from the latest published text
  const base = p.draft ?? p.history[0];
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={part === "info" ? "Журмын мэдээлэл засах" : p.draft ? "Ноорог засах" : "Шинэ хувилбар"} description={p.title}
        breadcrumbs={[{ label: "Дүрэм, журам", href: "/policies" }, { label: p.title, href: `/policies/${id}` }, { label: part === "info" ? "Засах" : "Хувилбар" }]} />
      <PolicyForm part={part} policyId={id} firstVersion={p.history.length === 0} options={await policyFormOptions(orgId)}
        info={{ title: p.title, code: p.code ?? "", category: p.category ?? "", ackDays: String(p.ackDays), ...p.targets }}
        version={{
          body: base?.body ?? "", fileUrl: p.draft?.fileUrl ?? "", fileName: p.draft?.fileName ?? "", changeNote: p.draft?.changeNote ?? "",
          effectiveDate: p.draft?.effectiveDate ?? ubToday(), requiresAck: p.draft?.requiresAck ?? true,
        }} />
    </div>
  );
}
