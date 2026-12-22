import { PageHeader } from "@/components/shared";
import { getSessionOrgId } from "@/lib/rbac";
import { getAttendanceSettings, publicSettings } from "@/lib/attendance/load";
import { listDeviceUsersCore } from "@/lib/attendance/admin";
import { AttendanceSettingsClient } from "./_components/AttendanceSettingsClient";
import { DeviceIdsClient } from "./_components/DeviceIdsClient";

/** MP-01: ирцийн тохиргоо + төхөөрөмжийн ID (attendance:manage — layout.tsx guard). */
export default async function AttendanceSettingsPage() {
  const orgId = await getSessionOrgId();
  const [settings, devices] = await Promise.all([getAttendanceSettings(orgId), listDeviceUsersCore(orgId)]);
  return (
    <div className="space-y-6">
      <PageHeader title="Ирцийн тохиргоо" description="Ажлын цаг, тэвчих хугацаа, бүртгэлийн аргууд, төхөөрөмжийн ID" />
      <AttendanceSettingsClient initial={publicSettings(settings)} />
      <DeviceIdsClient initial={devices} />
    </div>
  );
}
