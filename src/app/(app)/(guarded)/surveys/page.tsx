import { PageHeader } from "@/components/shared";
import { getMySurveys } from "@/server/actions/survey-take";
import { MySurveyList } from "./_components/MySurveyList";

export const metadata = { title: "Миний судалгаа" };

export default async function MySurveysPage() {
  const result = await getMySurveys();
  const surveys = result.ok ? result.data : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Миний судалгаа"
        description="Танд оногдсон судалгаанууд"
      />
      <MySurveyList surveys={surveys} />
    </div>
  );
}
