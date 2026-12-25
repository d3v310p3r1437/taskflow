import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState, PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { safetyUnits } from "@/lib/safety/core";
import { canInspect } from "@/lib/safety/inspection-rules";
import { listChecklists } from "@/lib/safety/inspections";
import { resolveSafetyAccess } from "@/lib/safety/scope";
import { ubToday } from "@/lib/utils/tz";
import { StartInspectionForm } from "../../_components/StartInspectionForm";

export default async function NewInspectionPage() {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const access = await resolveSafetyAccess(session.user.id, orgId);
  if (!canInspect(access)) redirect("/forbidden");
  const anyUnit = access.manage || !!access.inspect;
  const [sheets, units] = await Promise.all([listChecklists(orgId), safetyUnits(orgId, anyUnit ? undefined : access)]);
  const active = sheets.filter((s) => s.isActive);
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Үзлэг эхлүүлэх" description="Хариулт бүр бөглөх явцад хадгалагдана. Дуусаагүй үзлэгээ дараа нь үргэлжлүүлж болно."
        breadcrumbs={[{ label: "ХАБЭА-н үзлэг", href: "/safety/inspections" }, { label: "Эхлүүлэх" }]} />
      {active.length === 0 ? (
        <div className="flex flex-col items-center">
          <EmptyState title="Хяналтын хуудас алга" description={access.manage ? "Эхлээд байгууллагынхаа хяналтын хуудсыг үүсгэнэ үү." : "ХАБЭА удирдах эрхтэй хүнээр хяналтын хуудас үүсгүүлнэ үү."} />
          {access.manage && <Link href="/safety/checklists/new" className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">Хяналтын хуудас үүсгэх</Link>}
        </div>
      ) : <StartInspectionForm sheets={active.map(({ id, title, questions }) => ({ id, title, questions }))} units={units} unitRequired={!anyUnit} today={ubToday()} />}
    </div>
  );
}
