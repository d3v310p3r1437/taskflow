"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BasicInfoTab } from "./BasicInfoTab";
import { EducationTab } from "./EducationTab";
import { CompetencyTab } from "./CompetencyTab";
import { EmploymentTab } from "./EmploymentTab";
import type { CompetencyEntry } from "@/server/actions/employee-details";
import type { EmployeeEducation, EmployeeTraining, EmployeeLanguage, EmploymentHistory, EmployeeAppointment } from "@/db/schema";

type EmployeeData = {
  clanName?: string | null;
  citizenship?: string | null;
  gender?: string | null;
  birthDate?: string | null;
  ethnicity?: string | null;
  maritalStatus?: string | null;
  socialInsuranceNo?: string | null;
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
  canWrite: boolean;
  educations: EmployeeEducation[];
  trainings: EmployeeTraining[];
  competencies: CompetencyEntry[];
  languages: EmployeeLanguage[];
  employmentHistory: EmploymentHistory[];
  appointments: EmployeeAppointment[];
  orgUnits: OrgUnitSimple[];
  positionList: PositionSimple[];
}

export function EmployeeDetailTabs({
  employee, profileId, canWrite,
  educations, trainings, competencies, languages,
  employmentHistory, appointments, orgUnits, positionList,
}: Props) {
  return (
    <Tabs defaultValue="basic">
      <TabsList className="mb-6 h-auto p-1 rounded-lg bg-muted/50 border border-border gap-0.5">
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
      </TabsList>

      <TabsContent value="basic">
        <BasicInfoTab employee={employee} />
      </TabsContent>

      <TabsContent value="employment">
        <EmploymentTab
          profileId={profileId}
          canWrite={canWrite}
          history={employmentHistory}
          appointments={appointments}
          orgUnits={orgUnits}
          positionList={positionList}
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
        />
      </TabsContent>
    </Tabs>
  );
}
