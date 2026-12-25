import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { HSE_EVENT_LABELS, HSE_INJURY_DEGREE_LABELS, HSE_KIND_LABELS, HSE_SEVERITY_LABELS } from "@/db/schema/safety";
import { getSafetyReport, safetyPeople, safetyUnits } from "@/lib/safety/core";
import { isAccident, isActive, isUnfinished } from "@/lib/safety/rules";
import { resolveSafetyAccess } from "@/lib/safety/scope";
import { ubToday } from "@/lib/utils/tz";
import { ActionControls } from "../_components/ActionControls";
import { ActionBadges, ReportStatusBadge } from "../_components/badges";
import { AccidentSteps } from "../_components/AccidentSteps";
import { AddActionForm, AssessForm, FindingsForm, InjuryForm, RemoveInjury, ReportButtons } from "../_components/ReportPanels";

function Item({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-foreground">{children}</dd>
    </div>
  );
}

function Photos({ ids, label }: { ids: string[]; label: string }) {
  if (ids.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label={label}>
      {ids.map((id, i) => (
        <li key={id}>
          <a href={`/api/safety/photos/${id}`} target="_blank" rel="noreferrer" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/safety/photos/${id}`} alt={`${label} ${i + 1}, томоор харах`} loading="lazy" className="size-28 rounded-md border border-border object-cover" />
          </a>
        </li>
      ))}
    </ul>
  );
}

export default async function SafetyReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  if (!z.string().uuid().safeParse(id).success) notFound();
  const orgId = await getSessionOrgId();
  const access = await resolveSafetyAccess(session.user.id, orgId);
  const r = await getSafetyReport({ orgId, userId: session.user.id, access }, id);
  if (!r) notFound(); // also for a report the viewer may not see
  const { rights } = r, today = ubToday();
  const [people, units] = await Promise.all([
    rights.assess || rights.addAction || rights.injuries ? safetyPeople(orgId) : [],
    rights.assess ? safetyUnits(orgId, access) : [],
  ]);
  const blocked = rights.assess && r.actions.some((a) => isUnfinished(a.status));
  const card = "space-y-4 rounded-xl border border-border bg-card p-5";

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={r.location} description={`${r.number} · ${HSE_KIND_LABELS[r.kind]}`}
        breadcrumbs={[{ label: "Зөрчил, осол", href: "/safety" }, { label: r.number }]}
        actions={<ReportStatusBadge status={r.status} />} />
      {(rights.close || rights.reject || blocked) && (
        <div className="flex flex-wrap items-center gap-2" data-testid="safety-buttons">
          <ReportButtons id={id} close={rights.close} reject={rights.reject} />
          {blocked && <p className="text-sm text-muted-foreground">Бүх залруулах арга хэмжээ баталгаажсаны дараа мэдээллийг хаана.</p>}
        </div>
      )}
      <section aria-label="Мэдээлэл" className={card}>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Item label="Болсон">{r.occurredOn}{r.occurredTime && ` ${r.occurredTime}`}</Item>
          <Item label="Эрсдэлийн түвшин">{HSE_SEVERITY_LABELS[r.severity]}</Item>
          <Item label="Нэгж">{r.unit ?? "Заагаагүй"}</Item>
          {r.reporter && <Item label="Мэдээлсэн">{r.reporter}</Item>}
          <Item label="Бүртгэсэн">{r.createdAt}</Item>
          {r.full && <Item label="Судлах хариуцагч">{r.investigator ?? "Томилоогүй"}</Item>}
          {r.closedAt && <Item label="Хаасан">{r.closedAt}</Item>}
          <Item wide label="Юу болсон">{r.description}</Item>
          {r.rejectReason && <Item wide label="Үндэслэлгүй гэсэн шалтгаан">{r.rejectReason}</Item>}
        </dl>
        <Photos ids={r.photos} label="Мэдээллийн зураг" />
      </section>
      {r.full && isAccident(r.kind) && isActive(r.status) && <AccidentSteps actDue={r.actDue} />}
      {rights.assess && (
        <AssessForm key={`${r.kind}-${r.severity}-${r.orgUnitId}-${r.investigatorId}`} id={id} initial={{ kind: r.kind, severity: r.severity, orgUnitId: r.orgUnitId, investigatorId: r.investigatorId }} units={units} people={people} />
      )}
      {rights.findings
        ? <FindingsForm key={r.findings} id={id} findings={r.findings ?? ""} />
        : r.findings && (
          <section aria-labelledby="safety-findings-h" className={card}>
            <h2 id="safety-findings-h" className="font-medium">Шалтгаан, дүгнэлт</h2>
            <p className="whitespace-pre-wrap break-words text-sm">{r.findings}</p>
          </section>
        )}
      {r.injuries && (
        <section aria-labelledby="safety-injuries-h" className={card} data-testid="safety-injuries">
          <div>
            <h2 id="safety-injuries-h" className="font-medium">Осолдогчийн бүртгэл</h2>
            <p className="mt-1 text-sm text-muted-foreground">Эрүүл мэндийн мэдээлэл. Зөвхөн ХАБЭА удирдах эрхтэй хүн, судлах хариуцагч харна.</p>
          </div>
          {r.injuries.length === 0 ? <p className="text-sm text-muted-foreground">Осолдогч бүртгээгүй.</p> : (
            <ul className="space-y-3">
              {r.injuries.map((x) => (
                <li key={x.id} className="flex items-start justify-between gap-3 border-l-2 border-border pl-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">{x.person} · {HSE_INJURY_DEGREE_LABELS[x.degree]}</p>
                    <p className="mt-0.5 whitespace-pre-wrap break-words">{x.description}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">Хөдөлмөрийн чадвар түр алдсан ажлын өдөр: {x.lostDays}</p>
                  </div>
                  {rights.injuries && <RemoveInjury id={id} injuryId={x.id} person={x.person} />}
                </li>
              ))}
            </ul>
          )}
          {rights.injuries && <InjuryForm id={id} people={people} />}
        </section>
      )}
      {(r.full || r.actions.length > 0) && (
        <section aria-labelledby="safety-actions-h" className={card} data-testid="safety-actions">
          <h2 id="safety-actions-h" className="font-medium">Залруулах арга хэмжээ</h2>
          {r.actions.length === 0 && <p className="text-sm text-muted-foreground">Залруулах арга хэмжээ бүртгээгүй.</p>}
          <ul className="space-y-4">
            {r.actions.map((a) => (
              <li key={a.id} className="space-y-3 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 break-words font-medium">{a.title}</p>
                  <ActionBadges status={a.status} overdue={a.overdue} />
                </div>
                <p className="text-sm text-muted-foreground">{a.assignee} · Хугацаа {a.dueDate}</p>
                {a.reason && <p className="whitespace-pre-wrap break-words rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning-emphasis">Шалтгаан: {a.reason}</p>}
                {a.doneNote && !a.rights.finish && <p className="whitespace-pre-wrap break-words text-sm">{a.doneNote}{a.doneAt && <span className="block text-xs text-muted-foreground">Хийсэн: {a.doneAt}</span>}</p>}
                <Photos ids={a.photos} label="Хийсэн ажлын зураг" />
                {a.verifiedBy && <p className="text-xs text-muted-foreground">Баталгаажуулсан: {a.verifiedBy} · {a.verifiedAt}</p>}
                {a.status === "done" && isActive(r.status) && !a.rights.verify && <p className="text-sm text-muted-foreground">Өөр хүн шалгаж, баталгаажуулахыг хүлээж байна.</p>}
                <ActionControls key={`${a.status}-${a.assigneeId}`} action={a} people={people} today={today} />
              </li>
            ))}
          </ul>
          {rights.addAction && <AddActionForm id={id} people={people} today={today} />}
        </section>
      )}
      {r.full && (
        <section aria-labelledby="safety-history-h" className={card}>
          <h2 id="safety-history-h" className="font-medium">Түүх</h2>
          <ol className="space-y-3" data-testid="safety-history">
            {r.events.map((e) => (
              <li key={e.id} className="border-l-2 border-border pl-3 text-sm">
                <p className="font-medium">{HSE_EVENT_LABELS[e.type]}</p>
                {e.note && <p className="mt-0.5 whitespace-pre-wrap break-words text-muted-foreground">{e.note}</p>}
                <p className="mt-0.5 text-xs text-muted-foreground">{e.actor ?? "Нэрээ нууцалсан"} · {e.at}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
