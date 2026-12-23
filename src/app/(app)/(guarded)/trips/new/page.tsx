import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { addDays } from "@/lib/attendance/dates";
import { MAX_BACKDATE_DAYS } from "@/lib/trips/rules";
import { ubToday } from "@/lib/utils/tz";
import { NewTripForm } from "../_components/NewTripForm";

export default async function NewTripPage() {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const people = await db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName }).from(users)
    .where(and(eq(users.organizationId, orgId), eq(users.isActive, true))).orderBy(asc(users.lastName), asc(users.firstName));
  const today = ubToday();
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Томилолтын хүсэлт" description="Батлагдсаны дараа томилолтын ажлын өдрүүд ирцэд «Томилолттой» гэж тооцогдоно."
        breadcrumbs={[{ label: "Албан томилолт", href: "/trips" }, { label: "Шинэ хүсэлт" }]} />
      <div className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">
        <NewTripForm
          people={people.map((p) => ({ id: p.id, name: [p.lastName, p.firstName].filter(Boolean).join(" ") }))}
          meId={session.user.id} today={today} minDate={addDays(today, -MAX_BACKDATE_DAYS)}
        />
      </div>
    </div>
  );
}
