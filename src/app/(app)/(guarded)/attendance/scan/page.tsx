import { PageHeader } from "@/components/shared";
import { getSessionOrgId } from "@/lib/rbac";
import { getAttendanceSettings } from "@/lib/attendance/load";
import { PUNCH_ERRORS } from "@/lib/attendance/punch";
import { QrScanner } from "../_components/QrScanner";

/** PWA plan, stage 4: read the entrance QR with the phone's camera without leaving the app. */
export default async function AttendanceScanPage() {
  const settings = await getAttendanceSettings(await getSessionOrgId());
  return (
    <div className="mx-auto max-w-md space-y-4">
      <PageHeader title="Ирц уншуулах" description="Үүдэнд байгаа QR кодыг хүрээнд багтаана уу" />
      {settings.methods.qr ? <QrScanner /> : <p role="alert" className="text-sm text-muted-foreground">{PUNCH_ERRORS.qrOff}</p>}
    </div>
  );
}
