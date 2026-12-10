import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { getEmployees } from "@/server/actions/employees";
import { guard, getMyPermissions } from "@/lib/rbac";
import { canAny, resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { EmployeesTable } from "../_components/EmployeesTable";
import { HrDashboardTab } from "../_components/HrDashboardTab";
import { HrChildrenTab } from "../_components/HrChildrenTab";
import { ChangeRequestsTab } from "../_components/ChangeRequestsTab";
import { HrDashboardSkeleton } from "../_components/dashboard/HrDashboardSkeleton";

type Tab = "employees" | "dashboard" | "children" | "requests";

const DESCRIPTIONS: Record<Tab, string> = {
  employees: "Байгууллагын ажилтануудын бүртгэл",
  dashboard: "Хүний нөөцийн ерөнхий тойм ба шинжилгээ",
  children: "Ажилчдын хүүхдийн мэдээлэл — насны бүлгээр",
  requests: "Ажилтнуудын холбоо болон хаяг мэдээлэл өөрчлөх хүсэлтүүд",
};

type SearchParams = { tab?: string; orgUnitId?: string; gender?: string; dateFrom?: string; dateTo?: string };

/**
 * PC-18: Хүний нөөц — «Ажилчид / Дашбоард / Хүүхдийн бүртгэл / Өөрчлөлтийн хүсэлт» (`?tab=`).
 * Old /hr/dashboard, /hr/children, /hr/change-requests redirect here (notification links included).
 */
export default async function HrPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [perms, params] = await Promise.all([getMyPermissions(), searchParams]);
  const canRead = canAny(perms, ["hr:read", "hr:read:unit"]);
  const canWrite = canAny(perms, ["hr:write"]);
  const tabs: TabDef<Tab>[] = [
    { key: "employees", label: "Ажилчид", visible: canRead },
    { key: "dashboard", label: "Дашбоард", visible: canRead },
    { key: "children", label: "Хүүхдийн бүртгэл", visible: canAny(perms, ["children:read", "children:read:unit"]) },
    { key: "requests", label: "Өөрчлөлтийн хүсэлт", visible: canWrite },
  ];
  // Nothing visible → «Ажилчид», whose guard() redirects to /forbidden exactly as before.
  const tab = resolveTab(params.tab, tabs) ?? "employees";
  const tabParams = Promise.resolve(params);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хүний нөөц"
        description={DESCRIPTIONS[tab]}
        actions={
          canWrite && tab === "employees" ? (
            <Link
              href="/hr/new"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Шинэ ажилтан
            </Link>
          ) : undefined
        }
      />
      <TabNav tabs={tabs} active={tab} pathname="/hr" label="Хүний нөөцийн хэсгүүд" />
      {tab === "employees" && <Employees />}
      {tab === "dashboard" && (
        <Suspense fallback={<HrDashboardSkeleton />}>
          <HrDashboardTab searchParams={tabParams} />
        </Suspense>
      )}
      {tab === "children" && <HrChildrenTab searchParams={tabParams} />}
      {tab === "requests" && <ChangeRequestsTab />}
    </div>
  );
}

async function Employees() {
  return <EmployeesTable data={await guard(getEmployees())} />;
}
