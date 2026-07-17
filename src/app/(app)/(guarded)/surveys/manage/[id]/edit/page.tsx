import { redirect, notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission } from "@/lib/rbac";
import { getSurveyForEdit, getSurveyTargetOptions } from "@/server/actions/survey";
import { SurveyForm } from "../../new/_components/SurveyForm";

export const metadata = { title: "Судалгаа засах" };

export default async function EditSurveyPage({ params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission("survey:manage");
  } catch {
    redirect("/forbidden");
  }

  const { id } = await params;
  const [editRes, optRes] = await Promise.all([
    getSurveyForEdit(id),
    getSurveyTargetOptions(),
  ]);

  if (!editRes.ok) notFound();
  const opts = optRes.ok ? optRes.data : { units: [], positions: [], users: [] };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Судалгаа засах"
        description="Зөвхөн ноорог судалгааг засах боломжтой."
      />
      <SurveyForm
        units={opts.units}
        positions={opts.positions}
        users={opts.users}
        initial={editRes.data}
      />
    </div>
  );
}
