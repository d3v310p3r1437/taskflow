import { redirect } from "next/navigation";
import { getMyPermissions } from "@/lib/rbac";
import { getOrgValues } from "@/server/actions/org-values";
import { ValuesClient } from "./_components/ValuesClient";

export default async function ValuesSettingsPage() {
  const perms = await getMyPermissions();
  if (!perms.includes("*") && !perms.includes("values:manage")) {
    redirect("/forbidden");
  }

  const result = await getOrgValues();
  const values = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Үнэт зүйлс</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Байгууллагын үнэт зүйлсийг тохируулна уу. Магтаал (kudos) илгээхэд ашиглагдана.
        </p>
      </div>
      <ValuesClient initialValues={values} />
    </div>
  );
}
