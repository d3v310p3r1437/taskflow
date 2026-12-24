import { PageHeader } from "@/components/shared";
import { getSessionOrgId, guard, requirePermission } from "@/lib/rbac";
import { getPetitionSettings, listPetitionTopics } from "@/lib/petitions/core";
import { DeadlineForm, TopicList } from "../_components/SettingsForms";

export default async function PetitionSettingsPage() {
  await guard(requirePermission("petition:manage"));
  const orgId = await getSessionOrgId();
  const [settings, topics] = await Promise.all([getPetitionSettings(orgId), listPetitionTopics(orgId)]);
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Өргөдлийн тохиргоо" description="Хариу өгөх хугацаа, сэдвийн жагсаалт."
        breadcrumbs={[{ label: "Өргөдөл, гомдол", href: "/petitions" }, { label: "Тохиргоо" }]} />
      <DeadlineForm settings={settings} />
      <TopicList topics={topics} />
    </div>
  );
}
