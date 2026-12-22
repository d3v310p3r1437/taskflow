import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { resolveAttendanceScope, isAttendanceManager } from "@/lib/attendance/scope";
import { listCorrectionsCore, CORRECTION_MAX_AGE_DAYS } from "@/lib/attendance/corrections";
import { addDays } from "@/lib/attendance/dates";
import { ubToday } from "@/lib/utils/tz";
import { CorrectionsClient } from "./_components/CorrectionsClient";

interface PageProps {
  searchParams: Promise<{ date?: string }>;
}

/** MP-01: ирцийн засварын хүсэлт — ажилтан өөрийнхөө, менежер хүрээн доторх хүлээгдэж буй хүсэлтийг шийднэ. */
export default async function AttendanceCorrectionsPage({ searchParams }: PageProps) {
  const { date } = await searchParams;
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const scope = await resolveAttendanceScope(session.user.id, orgId);
  const manager = isAttendanceManager(scope);
  const [mine, pending] = await Promise.all([
    listCorrectionsCore({ orgId, userId: session.user.id }),
    manager ? listCorrectionsCore({ orgId, scope, status: "pending" }) : Promise.resolve([]),
  ]);
  const today = ubToday();
  const initialDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;

  return (
    <div className="space-y-6">
      <PageHeader title="Ирцийн засварын хүсэлт"
        description={`Ирсэн/явсан цагаа мартсан өдрөө ${CORRECTION_MAX_AGE_DAYS} хоногийн дотор засуулах хүсэлт илгээнэ.`} />
      <CorrectionsClient
        mine={mine}
        pending={pending.filter((r) => r.userId !== session.user.id)}
        canReview={manager}
        initialDate={initialDate}
        minDate={addDays(today, -CORRECTION_MAX_AGE_DAYS)}
        maxDate={today}
      />
    </div>
  );
}
