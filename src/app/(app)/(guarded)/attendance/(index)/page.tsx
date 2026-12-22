import Link from "next/link";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { resolveAttendanceScope, isAttendanceManager } from "@/lib/attendance/scope";
import { loadMyMonth, loadMyToday } from "@/lib/attendance/my";
import { toAttendanceRow, toTodayCard } from "@/lib/attendance/rows";
import { ubToday } from "@/lib/utils/tz";
import { addDays } from "@/lib/attendance/dates";
import { CORRECTION_MAX_AGE_DAYS } from "@/lib/attendance/corrections";
import { AttendanceCard } from "../_components/AttendanceCard";
import { MyAttendanceClient } from "../_components/MyAttendanceClient";

interface PageProps {
  searchParams: Promise<{ month?: string }>;
}

/** MP-01: «Ирц» — өөрийн сарын ирц (өдөр бүрийн төлөв, ирсэн/явсан цаг, хоцролт). */
export default async function AttendancePage({ searchParams }: PageProps) {
  const params = await searchParams;
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : ubToday().slice(0, 7);
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const [days, today, scope] = await Promise.all([
    loadMyMonth(orgId, session.user.id, month),
    loadMyToday(orgId, session.user.id),
    resolveAttendanceScope(session.user.id, orgId),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Ирц" description="Таны сарын ирц: ирсэн, явсан цаг, хоцролт, ажилласан цаг"
        actions={
          <>
            <Link href="/attendance/corrections" className="text-sm font-medium text-primary underline">Засварын хүсэлт</Link>
            {isAttendanceManager(scope) && (
              <Link href="/attendance/report" className="text-sm font-medium text-primary underline">Табель</Link>
            )}
            <PermissionGate permission="attendance:kiosk">
              <Link href="/attendance/kiosk" className="text-sm font-medium text-primary underline">QR дэлгэц нээх</Link>
            </PermissionGate>
            <PermissionGate permission="attendance:manage">
              <Link href="/attendance/settings" className="text-sm font-medium text-primary underline">Тохиргоо</Link>
              <Link href="/attendance/import" className="text-sm font-medium text-primary underline">Файл импорт</Link>
            </PermissionGate>
          </>
        }
      />
      <AttendanceCard data={toTodayCard(today)} showMonthLink={false} />
      <MyAttendanceClient month={month} rows={days.map((d) => toAttendanceRow(d.result))}
        correctable={{ min: addDays(ubToday(), -CORRECTION_MAX_AGE_DAYS), max: ubToday() }} />
    </div>
  );
}
