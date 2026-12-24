import { notFound } from "next/navigation";
import { z } from "zod";
import { Paperclip } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { PETITION_CHANNEL_LABELS, PETITION_EVENT_LABELS, PETITION_KIND_LABELS, type PetitionFileStage } from "@/db/schema/petitions";
import { assignOptions, getPetitionCore, type PetitionDetail } from "@/lib/petitions/core";
import { resolvePetitionAccess } from "@/lib/petitions/scope";
import { PetitionBadges } from "../_components/badges";
import { AnswerForm, AssignForm, PetitionActionsPanel } from "../_components/PetitionActionsPanel";

function Item({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-foreground">{children}</dd>
    </div>
  );
}

function Files({ p, stage }: { p: PetitionDetail; stage: PetitionFileStage }) {
  const files = p.attachments.filter((a) => a.stage === stage);
  if (files.length === 0) return null;
  return (
    <ul className="space-y-1.5">
      {files.map((a) => (
        <li key={a.id}>
          <a href={`/api/petitions/attachments/${a.id}`} className="inline-flex max-w-full items-center gap-2 text-sm text-primary hover:underline">
            <Paperclip className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{a.fileName}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export default async function PetitionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  if (!z.string().uuid().safeParse(id).success) notFound();
  const orgId = await getSessionOrgId();
  const access = await resolvePetitionAccess(session.user.id, orgId);
  const p = await getPetitionCore({ orgId, userId: session.user.id, access }, id);
  if (!p) notFound(); // also for a petition the viewer may not see
  const options = p.actions.assign ? await assignOptions(orgId, access) : null;
  const card = "space-y-3 rounded-xl border border-border bg-card p-5";
  const answered = p.answeredAt !== null;

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={p.subject} description={`${p.number} · ${PETITION_KIND_LABELS[p.kind]}`}
        breadcrumbs={[{ label: "Өргөдөл, гомдол", href: "/petitions" }, { label: p.number }]}
        actions={<PetitionBadges status={p.status} signal={p.signal} />} />
      <PetitionActionsPanel key={`${p.status}-${p.dueDate}`} id={id} actions={p.actions} receivedAt={p.receivedAt} dueDate={p.dueDate} />
      <dl className="grid gap-4 rounded-xl border border-border bg-card p-5 sm:grid-cols-2">
        <Item label="Хариу өгөх хугацаа">{p.dueDate}{p.dueDate !== p.originalDueDate && ` (анх ${p.originalDueDate})`}</Item>
        <Item label="Ирсэн">{p.receivedAt} · {PETITION_CHANNEL_LABELS[p.channel]}</Item>
        <Item label="Хариуцагч">{[p.unit, p.assignee].filter(Boolean).join(" · ") || "Хуваарилаагүй"}</Item>
        <Item label="Сэдэв">{p.topic ?? "Сэдэвгүй"}</Item>
        {p.subjectUser && <Item label="Дурдсан ажилтан">{p.subjectUser}</Item>}
        <Item label="Бүртгэсэн">{p.registeredBy} · {p.createdAt}</Item>
        <Item wide label="Агуулга">{p.body}</Item>
        {p.rejectReason && <Item wide label="Хамаарахгүй гэсэн шалтгаан">{p.rejectReason}</Item>}
      </dl>
      <section aria-labelledby="petition-citizen-h" className={card} data-testid="petition-citizen">
        <h2 id="petition-citizen-h" className="font-medium">Иргэний мэдээлэл</h2>
        {!p.personalVisible
          ? <p className="text-sm text-muted-foreground">Иргэний нэр, утас, хаяг, хавсралтыг зөвхөн бүртгэсэн хүн, хариуцагч, өргөдөл удирдах эрхтэй хүн харна.</p>
          : (
            <>
              {p.citizenName || p.citizenPhone || p.citizenAddress
                ? (
                  <dl className="grid gap-4 sm:grid-cols-2">
                    <Item label="Нэр">{p.citizenName ?? "—"}</Item>
                    <Item label="Утас">{p.citizenPhone ?? "—"}</Item>
                    <Item wide label="Хаяг">{p.citizenAddress ?? "—"}</Item>
                  </dl>
                )
                : <p className="text-sm text-muted-foreground">Нэргүй ирсэн.</p>}
              <Files p={p} stage="petition" />
            </>
          )}
      </section>
      {answered && (
        <section aria-labelledby="petition-reply-h" className={card} data-testid="petition-reply">
          <h2 id="petition-reply-h" className="font-medium">Хариу</h2>
          <p className="text-xs text-muted-foreground">{p.answeredBy ?? "—"} · {p.answeredAt}</p>
          <p className="whitespace-pre-wrap break-words text-sm">{p.answerText}</p>
          <Files p={p} stage="answer" />
        </section>
      )}
      {options && <AssignForm key={`${p.orgUnitId}-${p.assigneeId}`} id={id} {...options} assigneeId={p.assigneeId} orgUnitId={p.orgUnitId} />}
      {p.actions.answer && <AnswerForm id={id} draft={p.answerText ?? ""} />}
      <section aria-labelledby="petition-history-h" className={card}>
        <h2 id="petition-history-h" className="font-medium">Түүх</h2>
        <ol className="space-y-3" data-testid="petition-history">
          {p.events.map((e) => (
            <li key={e.id} className="border-l-2 border-border pl-3 text-sm">
              <p><span className="font-medium">{PETITION_EVENT_LABELS[e.type]}</span>{e.type !== "registered" && e.to && <>: {e.from && `${e.from} → `}{e.to}</>}</p>
              {e.note && <p className="mt-0.5 whitespace-pre-wrap break-words text-muted-foreground">{e.note}</p>}
              <p className="mt-0.5 text-xs text-muted-foreground">{e.actor ?? "—"} · {e.at}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
