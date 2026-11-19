import { guard, requirePermission } from "@/lib/rbac";
import { getSurveys } from "@/server/actions/survey";
import { SurveyManageClient } from "./SurveyManageClient";

/** PC-24: «Судалгаа удирдах» tab on /surveys (old /surveys/manage → ?tab=manage). */
export async function SurveyManageTab() {
  await guard(requirePermission("survey:manage"));
  const result = await getSurveys();
  return <SurveyManageClient surveys={result.ok ? result.data : []} />;
}
