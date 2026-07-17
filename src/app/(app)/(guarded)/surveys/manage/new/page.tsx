import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission } from "@/lib/rbac";
import { getSurveyTargetOptions } from "@/server/actions/survey";
import { SurveyForm } from "./_components/SurveyForm";

export const metadata = { title: "Шинэ судалгаа үүсгэх" };

export default async function NewSurveyPage() {
  try {
    await requirePermission("survey:manage");
  } catch {
    redirect("/forbidden");
  }

  const optRes = await getSurveyTargetOptions();
  const opts = optRes.ok ? optRes.data : { units: [], positions: [], users: [] };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Шинэ судалгаа үүсгэх"
        description="Асуулт зохиож, хамрах хүрээгээ сонгоод ноорог хадгална уу."
      />
      <SurveyForm units={opts.units} positions={opts.positions} users={opts.users} />
    </div>
  );
}
