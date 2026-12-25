import { and, eq } from "drizzle-orm";
import { PageHeader } from "@/components/shared";
import { db } from "@/db";
import { userOrgUnits } from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { safetyUnits } from "@/lib/safety/core";
import { ubToday } from "@/lib/utils/tz";
import { ReportForm } from "../_components/ReportForm";

export default async function NewSafetyReportPage() {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const [units, [own]] = await Promise.all([
    safetyUnits(orgId),
    db.select({ id: userOrgUnits.orgUnitId }).from(userOrgUnits).where(and(eq(userOrgUnits.userId, session.user.id), eq(userOrgUnits.isPrimary, true))).limit(1),
  ]);
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Зөрчил, осол мэдээлэх" description="Хүн гэмтсэн бол эхлээд яаралтай тусламж дуудаж, удирдлагадаа нэн даруй утсаар мэдэгдээрэй. Амь нас, эрүүл мэндэд аюултай нөхцөл үүсвэл та ажлаа зогсоох эрхтэй (ХАБЭА-н тухай хуулийн 18.1.4)."
        breadcrumbs={[{ label: "Зөрчил, осол", href: "/safety" }, { label: "Мэдээлэх" }]} />
      <ReportForm units={units} unitId={units.some((u) => u.id === own?.id) ? own.id : ""} today={ubToday()} />
    </div>
  );
}
