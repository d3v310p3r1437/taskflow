import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { resolveAttendanceScope } from "@/lib/attendance/scope";
import { getTimesheetCore } from "@/lib/attendance/timesheet-load";
import { ubToday } from "@/lib/utils/tz";
import { TimesheetClient } from "./_components/TimesheetClient";

interface PageProps {
  searchParams: Promise<{ month?: string; unit?: string }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** MP-01: сарын табель (attendance:manage / :unit — layout.tsx guard; scope-оор шүүгдэнэ). */
export default async function AttendanceReportPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : ubToday().slice(0, 7);
  const unitId = params.unit && UUID.test(params.unit) ? params.unit : undefined;
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const scope = await resolveAttendanceScope(session.user.id, orgId);
  const sheet = await getTimesheetCore({ orgId, scope, month, unitId });

  return (
    <div className="space-y-6">
      <PageHeader title="Ирцийн табель" description="Сарын табель: ажилтан бүрийн өдөр тутмын төлөв, хоцролт, ажилласан цаг" />
      <TimesheetClient sheet={sheet} unitId={unitId ?? ""} />
    </div>
  );
}
