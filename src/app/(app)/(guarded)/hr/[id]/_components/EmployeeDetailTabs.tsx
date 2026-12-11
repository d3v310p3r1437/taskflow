"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BasicInfoTab }     from "./BasicInfoTab";
import { EducationTab }     from "./EducationTab";
import { CompetencyTab }    from "./CompetencyTab";
import { EmploymentTab }    from "./EmploymentTab";
import { FamilyTab }        from "./FamilyTab";
import { ExtraTab }         from "./ExtraTab";
import { LegalTab }         from "./LegalTab";
import { EmployeeShiftTab } from "./EmployeeShiftTab";
import type { CompetencyEntry } from "@/server/actions/employee-details";
import type { AppointmentWithNames, SubstituteInfo } from "@/server/actions/employee-employment";
import type { PendingRequestRef } from "@/server/actions/employee-change-requests";
import type { EffectiveShift, EmployeeShiftSettingData, ShiftTypeItem } from "@/server/actions/work-schedule";
import type {
  EmployeeEducation, EmployeeTraining, EmployeeLanguage,
  EmploymentHistory, EmployeeLeave,
  EmployeeFamily, EmployeeMilitary, EmployeeAward,
  EmployeeLegalRecord, EmployeeWork, EmployeeChild, EmployeeDisabilityRecord,
} from "@/db/schema";

type EmployeeData = {
  firstName?: string | null;
  clanName?: string | null;
  citizenship?: string | null;
  gender?: string | null;
  birthDate?: string | null;
  ethnicity?: string | null;
  maritalStatus?: string | null;
  socialInsuranceNo?: string | null;
  pensionBasis?: string | null;
  pensionEligibleDate?: string | null;
  email: string;
  phone?: string | null;
  phone2?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  emergencyContactPhone?: string | null;
  birthProvince?: string | null;
  birthSum?: string | null;
  permanentAddress?: string | null;
  temporaryAddress?: string | null;
};

type OrgUnitSimple  = { id: string; name: string };
type PositionSimple = { id: string; name: string; orgUnitId: string | null };

interface Props {
  employee: EmployeeData;
  profileId: string;
  profileStatus: string;
  canWrite: boolean;
  canReadSensitive: boolean;
  canWriteSensitive?: boolean;
  isOwnProfile?: boolean;
  pendingCount?: number;
  pendingRequests?: PendingRequestRef[];
  educations: EmployeeEducation[];
  trainings: EmployeeTraining[];
  competencies: CompetencyEntry[];
  languages: EmployeeLanguage[];
  employmentHistory: EmploymentHistory[];
  appointments: AppointmentWithNames[];
  activeLeave: EmployeeLeave | null;
  activeSubstitutes: SubstituteInfo[];
  orgUnits: OrgUnitSimple[];
  positionList: PositionSimple[];
  orgName: string;
  familyItems: EmployeeFamily[];
  children: EmployeeChild[];
  military: EmployeeMilitary | null;
  awards: EmployeeAward[];
  legalRecords: EmployeeLegalRecord[];
  works: EmployeeWork[];
  disabilityRecords?: EmployeeDisabilityRecord[];
  canScheduleManage?: boolean;
  effectiveShift?: EffectiveShift | null;
  rawShiftSetting?: EmployeeShiftSettingData | null;
  activeShiftTypes?: ShiftTypeItem[];
}

export function EmployeeDetailTabs({
  employee, profileId, profileStatus, canWrite, canReadSensitive, canWriteSensitive,
  isOwnProfile, pendingCount, pendingRequests = [],
  educations, trainings, competencies, languages,
  employmentHistory, appointments, activeLeave, activeSubstitutes, orgUnits, positionList, orgName,
  familyItems, children, military, awards, legalRecords, works, disabilityRecords,
  canScheduleManage, effectiveShift, rawShiftSetting, activeShiftTypes = [],
}: Props) {
  const legalCanWrite = canWriteSensitive ?? canReadSensitive;
  return (
    <Tabs defaultValue="basic">
      <TabsList className="mb-6 h-auto p-1 rounded-lg bg-muted/50 border border-border gap-0.5 flex-wrap">
        <TabsTrigger value="basic" className="rounded-md px-4 py-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm">
          Үндсэн мэдээлэл
        </TabsTrigger>
        <TabsTrigger value="employment" className="rounded-md px-4 py-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm">
          Ажил эрхлэлт
        </TabsTrigger>
        <TabsTrigger value="education" className="rounded-md px-4 py-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm">
          Боловсрол &amp; Сургалт
        </TabsTrigger>
        <TabsTrigger value="competency" className="rounded-md px-4 py-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm">
          Чадамж &amp; Хэл
        </TabsTrigger>
        <TabsTrigger value="family" className="rounded-md px-4 py-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm">
          Гэр бүл, садан
        </TabsTrigger>
        <TabsTrigger value="extra" className="rounded-md px-4 py-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm">
          Бусад
        </TabsTrigger>
        {canReadSensitive && (
          <TabsTrigger value="legal" className="rounded-md px-4 py-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm text-danger-emphasis">
            Хууль зүй
          </TabsTrigger>
        )}
        {canScheduleManage && (
          <TabsTrigger value="shift" className="rounded-md px-4 py-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm">
            Цагийн хуваарь
          </TabsTrigger>
        )}
      </TabsList>

      <TabsContent value="basic">
        <BasicInfoTab employee={employee} isOwnProfile={isOwnProfile} pendingCount={pendingCount} />
      </TabsContent>

      <TabsContent value="employment">
        <EmploymentTab
          profileId={profileId}
          profileStatus={profileStatus}
          canWrite={canWrite}
          history={employmentHistory}
          appointments={appointments}
          activeLeave={activeLeave}
          activeSubstitutes={activeSubstitutes}
          orgUnits={orgUnits}
          positionList={positionList}
          orgName={orgName}
        />
      </TabsContent>

      <TabsContent value="education">
        <EducationTab
          profileId={profileId}
          canWrite={canWrite}
          educations={educations}
          trainings={trainings}
        />
      </TabsContent>

      <TabsContent value="competency">
        <CompetencyTab
          profileId={profileId}
          canWrite={canWrite}
          competencies={competencies}
          languages={languages}
          isOwnProfile={isOwnProfile}
          pendingRequests={pendingRequests}
        />
      </TabsContent>

      <TabsContent value="family">
        <FamilyTab
          profileId={profileId}
          canWrite={canWrite}
          items={familyItems}
          children={children}
          employeeGender={employee.gender}
          employeeFirstName={employee.firstName}
          isOwnProfile={isOwnProfile}
          pendingRequests={pendingRequests}
        />
      </TabsContent>

      <TabsContent value="extra">
        <ExtraTab
          profileId={profileId}
          canWrite={canWrite}
          military={military}
          awards={awards}
          works={works}
          disabilityRecords={disabilityRecords}
          isOwnProfile={isOwnProfile}
          pendingRequests={pendingRequests}
        />
      </TabsContent>

      {canReadSensitive && (
        <TabsContent value="legal">
          <LegalTab
            profileId={profileId}
            canWrite={legalCanWrite}
            legalRecords={legalRecords}
          />
        </TabsContent>
      )}

      {canScheduleManage && effectiveShift && (
        <TabsContent value="shift">
          <EmployeeShiftTab
            profileId={profileId}
            canWrite={!!canScheduleManage}
            effectiveShift={effectiveShift}
            rawSetting={rawShiftSetting ?? null}
            activeShiftTypes={activeShiftTypes}
          />
        </TabsContent>
      )}
    </Tabs>
  );
}
