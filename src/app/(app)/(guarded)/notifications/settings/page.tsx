import { PushSettings } from "@/components/pwa/PushSettings";
import { PageHeader } from "@/components/shared";
import { pushConfig } from "@/lib/push/send";
import { requireSession } from "@/lib/rbac";
import { getMyPushPreferences } from "@/server/actions/push";

export default async function PushSettingsPage() {
  const session = await requireSession();
  const config = pushConfig();
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Утасны мэдэгдэл" description="Систем хаалттай үед ирэх мэдэгдлийг тохируулна." />
      {config
        ? <PushSettings userId={session.user.id} publicKey={config.publicKey} initial={await getMyPushPreferences()} />
        : <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">Утасны мэдэгдэл энэ системд хараахан идэвхжээгүй байна.</p>}
    </div>
  );
}
