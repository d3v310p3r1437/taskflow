import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader, StatusBadge } from "@/components/shared";
import { HSE_ANSWER_LABELS, HSE_INSPECTION_STATUS_LABELS } from "@/db/schema/safety-inspections";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { safetyPeople } from "@/lib/safety/core";
import { bySection } from "@/lib/safety/inspection-rules";
import { getInspection, type InspectionDetail } from "@/lib/safety/inspections";
import { resolveSafetyAccess } from "@/lib/safety/scope";
import { ubToday } from "@/lib/utils/tz";
import { ActionBadges } from "../../_components/badges";
import { DiscardInspection } from "../../_components/DiscardInspection";
import { InspectionActionForm } from "../../_components/InspectionActionForm";
import { InspectionForm } from "../../_components/InspectionForm";

const VARIANT = { yes: "success", no: "danger", na: "neutral" } as const;

function Finished({ d, people, today }: { d: InspectionDetail; people: { id: string; name: string }[]; today: string }) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="inspection-score">
        {([["Биелэлт", d.score.percent === null ? "—" : `${d.score.percent}%`], ["Тийм", d.score.yes], ["Үгүй", d.score.no], ["Хамаарахгүй", d.score.na]] as const).map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-4"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-semibold">{value}</dd></div>
        ))}
      </dl>
      {d.report && (
        <p className="rounded-md bg-info-subtle px-3 py-2 text-sm text-info-emphasis">
          Залруулах арга хэмжээний явц, баталгаажуулалт: <Link href={`/safety/${d.report.id}`} className="font-medium underline">{d.report.number}</Link>
        </p>
      )}
      {bySection(d.answers).map((s, i) => (
        <section key={i} aria-label={s.section || "Асуултууд"} className="rounded-xl border border-border bg-card p-4 sm:p-5">
          {s.section && <h2 className="mb-3 font-medium">{s.section}</h2>}
          <ul className="divide-y divide-border">
            {s.rows.map((a) => (
              <li key={a.id} className="space-y-3 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words text-sm">{a.question}</p>
                  {a.answer && <StatusBadge variant={VARIANT[a.answer]} label={HSE_ANSWER_LABELS[a.answer]} className="shrink-0" />}
                </div>
                {a.note && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{a.note}</p>}
                {a.action && (
                  <div className="flex flex-wrap items-start justify-between gap-2 rounded-md bg-muted/50 p-3 text-sm">
                    <div className="min-w-0"><p className="break-words font-medium">{a.action.title}</p><p className="mt-0.5 text-muted-foreground">{a.action.assignee} · Хугацаа {a.action.dueDate}</p></div>
                    <ActionBadges status={a.action.status} overdue={(a.action.status === "open" || a.action.status === "returned") && a.action.dueDate < today} />
                  </div>
                )}
                {a.answer === "no" && !a.action && d.rights.addAction && <InspectionActionForm answer={a} people={people} today={today} />}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export default async function InspectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  if (!z.string().uuid().safeParse(id).success) notFound();
  const orgId = await getSessionOrgId();
  const d = await getInspection({ orgId, userId: session.user.id, access: await resolveSafetyAccess(session.user.id, orgId) }, id);
  if (!d) notFound(); // also for one the viewer may not see
  const people = d.rights.addAction ? await safetyPeople(orgId) : [];
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={d.title} description={[d.location, d.unit, d.inspectedOn, d.inspector].filter(Boolean).join(" · ")}
        breadcrumbs={[{ label: "ХАБЭА-н үзлэг", href: "/safety/inspections" }, { label: d.title }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge variant={d.status === "draft" ? "warning" : "success"} label={HSE_INSPECTION_STATUS_LABELS[d.status]} dot />
            {d.rights.discard && <DiscardInspection id={id} />}
          </div>
        } />
      {d.rights.edit ? <InspectionForm id={id} answers={d.answers} />
        : d.status === "draft" ? <p className="rounded-md bg-info-subtle px-3 py-2 text-sm text-info-emphasis">{d.inspector} үзлэгийг бөглөж байна. Дууссаны дараа үр дүн энд гарна.</p>
        : <Finished d={d} people={people} today={ubToday()} />}
    </div>
  );
}
