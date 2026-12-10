import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { getMyPermissions } from "@/lib/rbac";
import { canAny, resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { getMySurveys } from "@/server/actions/survey-take";
import { MySurveyList } from "../_components/MySurveyList";
import { SurveyManageTab } from "../_components/SurveyManageTab";

export const metadata = { title: "Судалгаа" };

type Tab = "my" | "manage";

/** PC-24: «Миний судалгаа» + «Удирдах» (old /surveys/manage → ?tab=manage). */
export default async function SurveysPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [perms, { tab: requested }] = await Promise.all([getMyPermissions(), searchParams]);
  const canManage = canAny(perms, ["survey:manage"]);
  const tabs: TabDef<Tab>[] = [
    { key: "my", label: "Миний судалгаа" },
    { key: "manage", label: "Удирдах", visible: canManage },
  ];
  const tab = resolveTab(requested, tabs, "my") ?? "my";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Судалгаа"
        description={tab === "manage" ? "Судалгаа үүсгэх, нийтлэх, хаах" : "Танд оногдсон судалгаанууд"}
        actions={
          canManage && tab === "manage" ? (
            <Link
              href="/surveys/manage/new"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 shadow-sm"
            >
              <Plus className="h-4 w-4" />
              Шинэ судалгаа
            </Link>
          ) : undefined
        }
      />
      <TabNav tabs={tabs} active={tab} pathname="/surveys" label="Судалгааны хэсгүүд" />
      {tab === "manage" ? <SurveyManageTab /> : <MySurveys />}
    </div>
  );
}

async function MySurveys() {
  const result = await getMySurveys();
  return <MySurveyList surveys={result.ok ? result.data : []} />;
}
