import Image from "next/image";
import { User } from "lucide-react";
import { getMyFullEmployeeData } from "@/server/actions/my-profile";
import { getMyPendingChangeRequests } from "@/server/actions/employee-change-requests";
import { getMyBadges, type MyBadgesData } from "@/server/actions/my-badges";
import { BadgeGlyph } from "@/components/badges/BadgeMedal";
import { getUserColor } from "@/lib/utils/unit-colors";
import { StatusBadge } from "@/components/shared";
import { EmployeeDetailTabs } from "@/app/(app)/(guarded)/hr/[id]/_components/EmployeeDetailTabs";
import { LEAVE_TYPE_LABELS } from "@/db/schema/employee-employment";
import type { LeaveType } from "@/db/schema/employee-employment";
import { MyPhotoUploadButton } from "./_components/MyPhotoUploadButton";
import { BirthdayPrivacyToggle } from "./_components/BirthdayPrivacyToggle";
import { MyBadgesSection } from "./_components/MyBadgesSection";
import { MyPendingRequests } from "./_components/MyPendingRequests";
import { ChangePasswordSection } from "./_components/ChangePasswordSection";
import { DelegationsSection } from "@/components/shared/DelegationsSection";
import { getMyDelegations } from "@/server/actions/delegations";
import { getMyModules } from "@/lib/modules/state";

/** Аватар хүрээнд харуулах featured tier (opt-out/нуусныг хүндэтгэнэ). Нэмэлт query биш. */
function resolveHeroTier(bd: MyBadgesData | null): { color: string; icon: string | null } | null {
  if (!bd || !bd.badgesVisible) return null;
  const candidates = bd.badges.filter((b) => !b.isHidden);
  if (candidates.length === 0) return null;
  const chosen =
    (bd.featuredBadgeId && candidates.find((b) => b.badgeId === bd.featuredBadgeId)) ||
    [...candidates].sort((a, b) => b.tierLevel - a.tierLevel)[0];
  return { color: chosen.tierColor, icon: chosen.icon };
}

export default async function MyProfilePage() {
  // RM-23: badges модуль унтраалттай бол цолны хэсэг/hero хүрээ харагдахгүй (action-ийг дуудахгүй).
  const badgesOn = (await getMyModules()).has("badges");
  const [data, pendingRequests, myBadgesResult, delegations] = await Promise.all([
    getMyFullEmployeeData(),
    getMyPendingChangeRequests(),
    badgesOn ? getMyBadges() : Promise.resolve(null),
    getMyDelegations(), // RM-04
  ]);
  const myBadges = myBadgesResult?.ok ? myBadgesResult.data : null;
  const heroTier = resolveHeroTier(myBadges);
  const pendingCount = pendingRequests.length;
  // pendingRequests carries entityType/action/targetId for per-record badges

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <User className="h-12 w-12 text-muted-foreground mb-4" />
        <p className="text-lg font-medium text-foreground">Нэвтэрсэн хэрэглэгч олдсонгүй</p>
      </div>
    );
  }

  const { employee } = data;
  const initials = `${employee.lastName?.charAt(0) ?? ""}${employee.firstName?.charAt(0) ?? ""}`.toUpperCase();
  const color = getUserColor(employee.id);
  const photo = employee.profilePhotoUrl ?? employee.avatarUrl;

  if (data.noProfile) {
    return (
      <div className="space-y-6">
        {/* Hero */}
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <div className="flex items-center gap-5">
            {photo ? (
              <div className="relative h-16 w-16 overflow-hidden rounded-full border border-border">
                <Image src={photo} alt={initials} fill className="object-cover" unoptimized />
              </div>
            ) : (
              <div
                className="flex h-16 w-16 items-center justify-center rounded-full text-lg font-bold"
                style={{ backgroundColor: color.bg, color: color.text, outline: `2px solid ${color.ring}`, outlineOffset: "2px" }}
              >
                {initials}
              </div>
            )}
            <div>
              <h1 className="text-xl font-semibold text-foreground">
                {employee.lastName} {employee.firstName}
              </h1>
              <p className="mt-0.5 font-mono text-sm text-muted-foreground">
                {employee.isForeign
                  ? `Гадаад: ${employee.foreignDocumentNumber ?? "—"}`
                  : (employee.registerNo ?? "—")}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-10 text-center">
          <User className="mx-auto h-10 w-10 text-muted-foreground mb-3" />
          <p className="text-base font-medium text-foreground">Таны хувийн хэрэг бүртгэгдээгүй байна</p>
          <p className="mt-1 text-sm text-muted-foreground">HR ажилтантай холбогдож хувийн хэрэгээ бүрдүүлнэ үү.</p>
        </div>

        <ChangePasswordSection />
        <DelegationsSection rows={delegations.mine} actingFor={delegations.actingFor} />
      </div>
    );
  }

  const {
    profileId,
    educations,
    trainings,
    competencies,
    languages,
    employmentHistory,
    appointments,
    activeLeave,
    familyItems,
    children,
    military,
    awards,
    legalRecords,
    works,
  } = data;

  return (
    <div className="space-y-6">
      {/* Hero card */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-5">
          <div className="relative flex-shrink-0">
            {photo ? (
              <div
                className="relative h-16 w-16 overflow-hidden rounded-full border border-border group cursor-pointer"
                style={heroTier ? { outline: `3px solid ${heroTier.color}`, outlineOffset: "2px" } : undefined}
              >
                <Image src={photo} alt={initials} fill className="object-cover" unoptimized />
                <MyPhotoUploadButton />
              </div>
            ) : (
              <div
                className="relative flex h-16 w-16 items-center justify-center rounded-full text-lg font-bold group cursor-pointer"
                style={{
                  backgroundColor: color.bg,
                  color: color.text,
                  outline: `${heroTier ? 3 : 2}px solid ${heroTier ? heroTier.color : color.ring}`,
                  outlineOffset: "2px",
                }}
              >
                {initials}
                <MyPhotoUploadButton />
              </div>
            )}
            {heroTier?.icon && (
              <span
                className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card leading-none"
                style={{ color: heroTier.color }}
              >
                <BadgeGlyph name={heroTier.icon} sizePx={12} />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold text-foreground">
              {employee.lastName} {employee.firstName}
            </h1>
            <p className="mt-0.5 font-mono text-sm text-muted-foreground">{employee.registerNo ?? "—"}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge
                variant={employee.isActive ? "success" : "neutral"}
                label={employee.isActive ? "Нэвтрэх боломжтой" : "Хандалт хаалттай"}
                dot
              />
              {employee.profileStatus && (
                <StatusBadge
                  variant={
                    employee.profileStatus === "active" ? "success"
                    : employee.profileStatus === "on_leave" ? "warning"
                    : "neutral"
                  }
                  label={
                    employee.profileStatus === "active" ? "Идэвхтэй"
                    : employee.profileStatus === "on_leave"
                      ? (activeLeave ? (LEAVE_TYPE_LABELS[activeLeave.leaveType as LeaveType] ?? "Чөлөөтэй") : "Чөлөөтэй")
                    : "Архив"
                  }
                  dot
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Privacy / feed settings */}
      {data.employee.hideBirthday !== undefined && (
        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-foreground mb-3">Нийтлэлийн тохиргоо</h2>
          <BirthdayPrivacyToggle initialHide={data.employee.hideBirthday ?? false} />
        </div>
      )}

      {/* Нууц үг солих */}
      <ChangePasswordSection />

      {/* RM-04: орлогч */}
      <DelegationsSection rows={delegations.mine} actingFor={delegations.actingFor} />

      {/* Q-46(1): хүлээгдэж буй хүсэлт — цуцлах */}
      <MyPendingRequests requests={pendingRequests} />

      {/* Миний цол */}
      {myBadges && <MyBadgesSection initial={myBadges} />}

      {/* Tabs — read-only except own contact/address */}
      <EmployeeDetailTabs
        employee={employee}
        profileId={profileId}
        profileStatus={employee.profileStatus ?? "active"}
        canWrite={false}
        canReadSensitive={true}
        canWriteSensitive={false}
        isOwnProfile={true}
        pendingCount={pendingCount}
        pendingRequests={pendingRequests}
        educations={educations}
        trainings={trainings}
        competencies={competencies}
        languages={languages}
        employmentHistory={employmentHistory}
        appointments={appointments}
        activeLeave={activeLeave}
        activeSubstitutes={[]}
        orgUnits={[]}
        positionList={[]}
        orgName=""
        familyItems={familyItems}
        children={children}
        military={military}
        awards={awards}
        legalRecords={legalRecords}
        works={works}
        disabilityRecords={[]}
      />
    </div>
  );
}
