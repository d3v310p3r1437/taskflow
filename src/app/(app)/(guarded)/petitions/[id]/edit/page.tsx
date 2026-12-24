import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { assignOptions, getPetitionCore, listPetitionTopics } from "@/lib/petitions/core";
import { resolvePetitionAccess } from "@/lib/petitions/scope";
import { ubToday } from "@/lib/utils/tz";
import { PetitionForm } from "../../_components/PetitionForm";

export default async function EditPetitionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  if (!z.string().uuid().safeParse(id).success) notFound();
  const orgId = await getSessionOrgId();
  const p = await getPetitionCore({ orgId, userId: session.user.id, access: await resolvePetitionAccess(session.user.id, orgId) }, id);
  if (!p?.actions.edit) notFound();
  const [topics, { people }] = await Promise.all([listPetitionTopics(orgId, true), assignOptions(orgId, { manage: true, register: true, unitIds: new Set() })]);
  // A switched-off topic or a deactivated employee already chosen stays selectable
  const keep = (list: { id: string; name: string }[], cur: string | null, name: string | null) =>
    cur && name && !list.some((x) => x.id === cur) ? [{ id: cur, name }, ...list] : list;
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Мэдээлэл засах" description={p.number}
        breadcrumbs={[{ label: "Өргөдөл, гомдол", href: "/petitions" }, { label: p.number, href: `/petitions/${id}` }, { label: "Засах" }]} />
      <PetitionForm id={id} topics={keep(topics, p.topicId, p.topic)} people={keep(people, p.subjectUserId, p.subjectUser)} today={ubToday()} deadline={null}
        initial={{
          kind: p.kind, channel: p.channel, topicId: p.topicId ?? "", subject: p.subject, body: p.body,
          citizenName: p.citizenName ?? "", citizenPhone: p.citizenPhone ?? "", citizenAddress: p.citizenAddress ?? "", subjectUserId: p.subjectUserId ?? "",
        }} />
    </div>
  );
}
