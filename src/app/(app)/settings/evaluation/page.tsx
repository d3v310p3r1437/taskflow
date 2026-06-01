import { guard } from "@/lib/rbac";
import { getCriteriaWeights, getGradeScale } from "@/server/actions/evaluation-config";
import { PageHeader } from "@/components/shared";
import { EvaluationConfigClient } from "./EvaluationConfigClient";

export default async function EvaluationSettingsPage() {
  const [criteria, gradeScales] = await Promise.all([
    guard(getCriteriaWeights()),
    guard(getGradeScale()),
  ]);

  return (
    <div>
      <PageHeader
        title="Үнэлгээний тохиргоо"
        description="Нийлмэл үнэлгээний шалгуурын жин болон үсгэн хүрээ тохируулах"
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Тохиргоо" },
          { label: "Үнэлгээ" },
        ]}
      />
      <EvaluationConfigClient criteria={criteria} gradeScales={gradeScales} />
    </div>
  );
}
