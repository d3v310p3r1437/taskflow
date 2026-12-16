import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Pencil, ArrowLeft } from "lucide-react";
import { getEmployeeById } from "@/server/actions/employees";
import {
  listEducation, listTrainings, listCompetencies, listLanguages,
} from "@/server/actions/employee-details";
import {
  listEmploymentHistory, listAppointments,
  listOrgUnitsForHr, listPositionsForHr,
  getActiveLeave, getActiveSubstitutes, getOrgNameForHr,
} from "@/server/actions/employee-employment";
import type { LeaveType } from "@/db/schema/employee-employment";
import { LEAVE_TYPE_LABELS } from "@/db/schema/employee-employment";
import {
  listFamily, getMilitary, listAwards, listLegalRecords, listWorks, listChildren,
  listDisabilityRecords,
} from "@/server/actions/employee-extra";
import {
  getEmployeeEffectiveShift, getEmployeeShiftSetting, listActiveShiftTypes,
} from "@/server/actions/work-schedule";
import { guard, getMyPermissions } from "@/lib/rbac";
import { getMyModules } from "@/lib/modules/state";
import { DelegationsSection } from "@/components/shared/DelegationsSection";
import { getUserDelegations } from "@/server/actions/delegations";
import { StatusBadge } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { getUserColor } from "@/lib/utils/unit-colors";
import { resolveFeaturedTiers } from "@/lib/badges/featured";
import { BadgeGlyph } from "@/components/badges/BadgeMedal";
import { EmployeeDetailTabs } from "./_components/EmployeeDetailTabs";
import { PhotoUploadButton } from "./_components/PhotoUploadButton";

export default async function EmployeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const employee = await guard(getEmployeeById(id));
  if (!employee) notFound();

  const profileId = employee.profileId;
  const myPerms = await getMyPermissions();

  const isStar              = myPerms.includes("*");
  const canWrite            = isStar || myPerms.includes("hr:write");
  const canReadSensitive    = isStar || myPerms.includes("hr:read-sensitive");
  // RM-23: work-schedule модуль унтраалттай бол ээлжийн таб/өгөгдөл огт уншихгүй (action нь FORBIDDEN шиднэ).
  const scheduleOn          = (await getMyModules()).has("work-schedule");
  const canScheduleManage   = scheduleOn && (isStar || myPerms.includes("schedule:manage") || myPerms.includes("hr:write"));
  // HR-014: a hr:read:unit reader reaches this page for employees in scope (getEmployeeById checks it),
  // but most tab loaders need full hr:read — skip them (empty tabs) instead of a 500.
  const canReadFull         = isStar || myPerms.includes("hr:read");
  const canReadChildren     = myPerms.includes("*") || myPerms.includes("children:read") || myPerms.includes("children:read:unit");
  const fullId              = canReadFull ? profileId : null;
  const fullOrgId           = canReadFull ? employee.organizationId : null;

  const [
    educations, trainings, competencies, languages,
    employmentHistory, appointments, activeLeave, activeSubstitutes,
    orgUnits, positionList,
    familyItems, children, military, awards, works,
    legalRecords, disabilityRecords,
    effectiveShiftResult, rawShiftSettingResult, activeShiftTypesResult,
    orgName,
  ] = await guard(Promise.all([
    fullId ? listEducation(fullId)          : Promise.resolve([]),
    fullId ? listTrainings(fullId)          : Promise.resolve([]),
    fullId ? listCompetencies(fullId)       : Promise.resolve([]),
    fullId ? listLanguages(fullId)          : Promise.resolve([]),
    fullId ? listEmploymentHistory(fullId)  : Promise.resolve([]),
    fullId ? listAppointments(fullId)       : Promise.resolve([]),
    fullId ? getActiveLeave(fullId)         : Promise.resolve(null),
    fullId ? getActiveSubstitutes(fullId)   : Promise.resolve([]),
    fullOrgId ? listOrgUnitsForHr(fullOrgId)  : Promise.resolve([]),
    fullOrgId ? listPositionsForHr(fullOrgId) : Promise.resolve([]),
    fullId ? listFamily(fullId)             : Promise.resolve([]),
    profileId && canReadChildren ? listChildren(profileId) : Promise.resolve([]),
    fullId ? getMilitary(fullId)            : Promise.resolve(null),
    fullId ? listAwards(fullId)             : Promise.resolve([]),
    fullId ? listWorks(fullId)              : Promise.resolve([]),
    profileId && canReadSensitive ? listLegalRecords(profileId) : Promise.resolve([]),
    profileId && canWrite ? listDisabilityRecords(profileId) : Promise.resolve([]),
    profileId && canScheduleManage ? getEmployeeEffectiveShift(profileId) : Promise.resolve({ ok: true as const, data: null }),
    profileId && canScheduleManage ? getEmployeeShiftSetting(profileId)   : Promise.resolve({ ok: true as const, data: null }),
    canScheduleManage ? listActiveShiftTypes() : Promise.resolve({ ok: true as const, data: [] }),
    fullOrgId ? getOrgNameForHr(fullOrgId) : Promise.resolve(""),
  ]));

  // RM-04: substitutes — HR (hr:write) manages anyone's
  const delegationsRes = canWrite ? await getUserDelegations(employee.id) : null;

  const initials = `${employee.lastName.charAt(0)}${employee.firstName.charAt(0)}`.toUpperCase();
  const color    = getUserColor(employee.id);
  // Featured tier хүрээ (opt-out/нуусныг хүндэтгэнэ)
  const heroTier = employee.organizationId
    ? (await resolveFeaturedTiers(employee.organizationId, [employee.id])).get(employee.id) ?? null
    : null;

  return (
    <div className="space-y-6">
      {/* Back + actions */}
      <div className="flex items-center justify-between">
        <Link
          href="/hr"
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Жагсаалт руу буцах
        </Link>
        <PermissionGate permission="hr:write">
          <Link
            href={`/hr/${employee.id}/edit`}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Pencil className="h-3.5 w-3.5" />
            Засах
          </Link>
        </PermissionGate>
      </div>

      {/* Hero card */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-5">
          {/* Цээж зураг: profilePhotoUrl эхлээд, дараа avatarUrl, эцэст инициал */}
          <div className="relative flex-shrink-0">
            {(employee.profilePhotoUrl ?? employee.avatarUrl) ? (
              <div
                className={`relative h-16 w-16 overflow-hidden rounded-full border border-border${canWrite && profileId ? " group cursor-pointer" : ""}`}
                style={heroTier ? { outline: `3px solid ${heroTier.color}`, outlineOffset: "2px" } : undefined}
              >
                <Image src={(employee.profilePhotoUrl ?? employee.avatarUrl)!} alt={initials} fill className="object-cover" unoptimized />
                {canWrite && profileId && <PhotoUploadButton profileId={profileId} />}
              </div>
            ) : (
              <div
                className={`relative flex h-16 w-16 items-center justify-center rounded-full text-lg font-bold${canWrite && profileId ? " group cursor-pointer" : ""}`}
                style={{
                  backgroundColor: color.bg,
                  color: color.text,
                  outline: `${heroTier ? 3 : 2}px solid ${heroTier ? heroTier.color : color.ring}`,
                  outlineOffset: "2px",
                }}
              >
                {initials}
                {canWrite && profileId && <PhotoUploadButton profileId={profileId} />}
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
            <p className="mt-0.5 font-mono text-sm text-muted-foreground">
              {employee.isForeign
                ? `Гадаад: ${employee.foreignDocumentNumber ?? "—"}`
                : (employee.registerNo ?? "—")}
            </p>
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

      {/* RM-04: орлогч */}
      {delegationsRes?.ok && (
        <DelegationsSection rows={delegationsRes.data} delegatorId={employee.id} title="Орлогч (ХН)" />
      )}

      {/* Tabs */}
      <EmployeeDetailTabs
        employee={employee}
        profileId={profileId ?? ""}
        profileStatus={employee.profileStatus ?? "active"}
        canWrite={canWrite && !!profileId}
        canReadSensitive={canReadSensitive && !!profileId}
        educations={educations}
        trainings={trainings}
        competencies={competencies}
        languages={languages}
        employmentHistory={employmentHistory}
        appointments={appointments}
        activeLeave={activeLeave}
        activeSubstitutes={activeSubstitutes}
        orgUnits={orgUnits}
        positionList={positionList}
        orgName={orgName}
        familyItems={familyItems}
        children={children}
        military={military}
        awards={awards}
        legalRecords={legalRecords}
        works={works}
        disabilityRecords={disabilityRecords}
      canScheduleManage={canScheduleManage && !!profileId}
      effectiveShift={effectiveShiftResult.ok ? effectiveShiftResult.data : null}
      rawShiftSetting={rawShiftSettingResult.ok ? rawShiftSettingResult.data : null}
      activeShiftTypes={activeShiftTypesResult.ok ? activeShiftTypesResult.data : []}
      />
    </div>
  );
}
