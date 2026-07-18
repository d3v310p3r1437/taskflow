import { redirect } from "next/navigation";
import { getMyPermissions } from "@/lib/rbac";
import { getReviewCompetencies } from "@/server/actions/review-competencies";
import { CompetenciesClient } from "./_components/CompetenciesClient";

export default async function CompetenciesSettingsPage() {
  const perms = await getMyPermissions();
  if (!perms.includes("*") && !perms.includes("review:manage")) {
    redirect("/forbidden");
  }

  const result = await getReviewCompetencies();
  const competencies = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Ур чадвар</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          360° санал өгөхөд ашиглах ур чадваруудыг тохируулна уу.
        </p>
      </div>
      <CompetenciesClient initialItems={competencies} />
    </div>
  );
}
