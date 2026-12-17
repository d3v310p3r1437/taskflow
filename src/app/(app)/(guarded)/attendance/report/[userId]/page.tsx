import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { resolveAttendanceScope } from "@/lib/attendance/scope";
import { getTimesheetCore } from "@/lib/attendance/timesheet-load";
import { toAttendanceRow } from "@/lib/attendance/rows";
import { ubToday } from "@/lib/utils/tz";
import { MyAttendanceClient } from "../../_components/MyAttendanceClient";

interface PageProps {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ month?: string }>;
}

/** MP-01: нэг ажилтны сарын дэлгэрэнгүй — зөвхөн менежерийн хүрээн дэх ажилтан (табелиас шүүгдэнэ). */
export default async function EmployeeMonthPage({ params, searchParams }: PageProps) {
  const [{ userId }, sp] = await Promise.all([params, searchParams]);
  const month = sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : ubToday().slice(0, 7);
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const scope = await resolveAttendanceScope(session.user.id, orgId);
  const sheet = await getTimesheetCore({ orgId, scope, month });
  const row = sheet.rows.find((r) => r.userId === userId);
  if (!row) redirect("/forbidden"); // outside the manager scope (D-51: no 404 helper under loading.tsx)

  return (
    <div className="space-y-6">
      <PageHeader title={row.name} description={`${row.unit || "Нэгжгүй"} — ${month} сарын ирц`}
        breadcrumbs={[{ label: "Ирц", href: "/attendance" }, { label: "Табель", href: `/attendance/report?month=${month}` }, { label: row.name }]} />
      <MyAttendanceClient month={month} rows={row.days.map(toAttendanceRow)} basePath={`/attendance/report/${userId}`} />
    </div>
  );
}
