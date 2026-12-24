import { PageHeader } from "@/components/shared";
import { PETITION_DAY_MODE_LABELS } from "@/db/schema/petitions";
import { redirect } from "next/navigation";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { assignOptions, getPetitionSettings, listPetitionTopics } from "@/lib/petitions/core";
import { resolvePetitionAccess } from "@/lib/petitions/scope";
import { ubToday } from "@/lib/utils/tz";
import { PetitionForm } from "../_components/PetitionForm";

export default async function NewPetitionPage() {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  if (!(await resolvePetitionAccess(session.user.id, orgId)).register) redirect("/forbidden");
  const [topics, { people }, settings] = await Promise.all([
    listPetitionTopics(orgId, true),
    assignOptions(orgId, { manage: true, register: true, unitIds: new Set() }), // everyone: whom the petition is about
    getPetitionSettings(orgId),
  ]);
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Өргөдөл бүртгэх" description="Дугаар автоматаар олгогдоно. Бүртгэсний дараа хариуцагч хуваарилна."
        breadcrumbs={[{ label: "Өргөдөл, гомдол", href: "/petitions" }, { label: "Бүртгэх" }]} />
      <PetitionForm topics={topics} people={people} today={ubToday()}
        deadline={settings && `${settings.dueDays} хоног (${PETITION_DAY_MODE_LABELS[settings.dayMode].toLowerCase()})`}
        initial={{ kind: "request", channel: "in_person", topicId: "", subject: "", body: "", citizenName: "", citizenPhone: "", citizenAddress: "", subjectUserId: "" }} />
    </div>
  );
}
