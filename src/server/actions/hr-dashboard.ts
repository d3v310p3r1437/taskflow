"use server";

import { eq, and, inArray, gte, lte, sql, or, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { withOrgOrSystem, type DbClient } from "@/db/with-org";
import {
  users,
  employeeProfiles,
  employeeAppointments,
  employeeChangeRequests,
  employeeLeaves,
  employeeDisabilityRecords,
  userOrgUnits,
  orgUnits,
  positions,
  employeeEducation,
  employeeLanguages,
  employeeCompetencies,
  employmentHistory,
  tasks,
  EDUCATION_LEVELS,
  EDUCATION_LEVEL_LABELS,
  COMPETENCY_KEYS,
  COMPETENCY_LABELS,
  POSITION_TYPE_LABELS,
  LEAVE_TYPE_LABELS,
  APPOINTMENT_SUBTYPES,
} from "@/db/schema";
import { requireAnyPermission, getSessionOrgId, isSuperAdmin, getUnitScopeIds, getMyPermissions } from "@/lib/rbac";
import { collectDescendantUnitIds } from "@/server/queries/org-units";
import { mergeAndSumMonths, monthsBetween } from "@/lib/utils/service-duration";
import { disabilityOverlapsYear } from "@/lib/utils/leave-entitlement";

import { calcHeadcount } from "@/lib/hr/headcount";
import type { PensionBasis } from "@/lib/hr/pension-basis";
import { MIN_RETIREMENT_AGE, RETIREMENT_WARN_YEARS, yearsBefore, calcAge, retirementStatus } from "@/lib/hr/retirement";
import { headcountWhere } from "@/server/queries/headcount";
import { ubToday } from "@/lib/utils/tz";

export type HrDashboardFilters = {
  orgUnitId?: string;
  gender?: string;
  dateFrom: string;
  dateTo: string;
};

export type HrDashboardData = {
  // Snapshot (unit+gender шүүгдэнэ, интервалаас ХАМААРАХГҮЙ)
  totalEmployees: number;
  activeEmployees: number;
  archivedEmployees: number;
  // Томилгооны subtype тус бүрийн идэвхтэй тоо (is_current=true)
  subtypeCounts: Record<string, number>;
  // Орлон гүйцэтгэх — covers_user_id IS NOT NULL (бүх subtype)
  coversCount: number;
  // Хавсран + covers_user_id IS NOT NULL (хүний оронд хавсран)
  havsranCoversCount: number;
  pendingRequests: number;
  // Event (unit+gender+date шүүгдэнэ)
  appointedInPeriod: number;
  dismissedInPeriod: number;
  newlyRegistered: number;
  // Charts (unit+gender шүүгдэнэ, интервалаас ХАМААРАХГҮЙ)
  genderBreakdown: { male: number; female: number; other: number };
  ageGroups: { label: string; count: number }[];
  byUnit: { unitId: string; unitName: string; count: number }[];
  // Боловсрол & хэл
  educationBreakdown: { level: string; label: string; count: number }[];
  languageBreakdown: {
    language: string;
    beginner: number;
    intermediate: number;
    advanced: number;
    total: number;
  }[];
  // Чадамж
  competencyAverages: { key: string; label: string; avg: number }[];
  // Ажилласан хугацаа
  //   org   = байгуулагад N жил ажилласан ажилтны тоо (ногоон, доод)
  //   extra = нийт стажийн bucket нь байгуулагадаас өндөр ажилтны тоо (индиго, дээд)
  serviceGroups: { label: string; org: number; extra: number }[];
  // Тэтгэврийн анхааруулга
  retirementApproaching: {
    userId: string;
    firstName: string;
    lastName: string;
    age: number | null;
    unitName: string | null;
    gender: string;
    /** Q-56: "approaching" = within 2 years, "reached" = at/over the age (not grounds for dismissal) */
    status: "approaching" | "reached";
    retirementDate: string;
    /** RM-05: basis actually applied ("general" = 5.1.1) */
    basis: PensionBasis;
  }[];
  // Албан тушаалын бүтэц
  positionTypeBreakdown: { type: string; label: string; count: number }[];
  // Чөлөө
  onLeaveEmployees: number;
  leaveByType: { leaveType: string; label: string; count: number }[];
  retiredInPeriod: number;
  activeLeaveList: {
    userId: string;
    firstName: string;
    lastName: string;
    unitName: string | null;
    leaveType: string;
    startDate: string;
    expectedEndDate: string | null;
  }[];
  // Хөдөлмөрийн чадвар алдалт (идэвхтэй, зөвхөн hr:write — эмнэлгийн онош ХАРУУЛАХГҮЙ)
  disabilityActiveCount: number;
  disabilityList: {
    userId: string;
    firstName: string;
    lastName: string;
    unitName: string | null;
    percentage: number | null;
    endDate: string | null;
  }[];
  // Даалгаврын статистик
  taskStats: {
    assignedInPeriod: number;
    closedInPeriod: number;
    cancelledInPeriod: number;
    activeNow: number;
    inReviewNow: number;
    overdueNow: number;
    orgAvgStarRating: number | null;
  };
  topPerformers: {
    userId: string;
    firstName: string;
    lastName: string;
    unitName: string | null;
    closedCount: number;
    avgStarRating: number;
  }[];
  unitTaskComparison: {
    unitId: string;
    unitName: string;
    closedCount: number;
    avgStarRating: number | null;
    overdueCount: number;
  }[];
};

function emptyDashboard(isScopedView: boolean): HrDashboardData & { isScopedView: boolean } {
  return {
    totalEmployees: 0, activeEmployees: 0, archivedEmployees: 0, onLeaveEmployees: 0,
    subtypeCounts: {}, coversCount: 0, havsranCoversCount: 0, pendingRequests: 0,
    appointedInPeriod: 0, dismissedInPeriod: 0, newlyRegistered: 0,
    genderBreakdown: { male: 0, female: 0, other: 0 },
    ageGroups: [], byUnit: [], educationBreakdown: [], languageBreakdown: [],
    competencyAverages: [], serviceGroups: [], retirementApproaching: [],
    positionTypeBreakdown: [], leaveByType: [], retiredInPeriod: 0, activeLeaveList: [],
    disabilityActiveCount: 0, disabilityList: [],
    taskStats: { assignedInPeriod: 0, closedInPeriod: 0, cancelledInPeriod: 0, activeNow: 0, inReviewNow: 0, overdueNow: 0, orgAvgStarRating: null },
    topPerformers: [], unitTaskComparison: [], isScopedView,
  };
}

export async function getHrDashboardData(
  filters: HrDashboardFilters
): Promise<HrDashboardData & { isScopedView: boolean }> {
  const { session, grantedKeys } = await requireAnyPermission(["hr:read", "hr:read:unit"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();
  const isScoped = !superAdmin && !grantedKeys.includes("hr:read") && grantedKeys.includes("hr:read:unit");

  // Хөдөлмөрийн чадвар алдалт нь эмнэлгийн эмзэг мэдээлэл (Бүлэг C-д hr:write-д хаасан)
  // тул дашбоард дээр зөвхөн hr:write эзэмшигчид харагдана. Бусдад хоосон → карт нуугдана.
  const myPerms = await getMyPermissions();
  const canSeeDisability = myPerms.includes("*") || myPerms.includes("hr:write");

  // Scope unit IDs for :unit permission
  let scopeUnitIds: string[] | null = null;
  if (isScoped && orgId) {
    scopeUnitIds = await getUnitScopeIds(session.user.id, orgId);
    // Fail-closed: if the user has no assigned units, return empty data
    if (scopeUnitIds.length === 0) return emptyDashboard(true);
  }

  // Resolve descendant unit IDs for user-selected filter, then intersect with scope
  let selectedUnitIds: string[] | null = null;
  if (filters.orgUnitId) {
    const orgIdForUnit =
      orgId ??
      (
        await db
          .select({ oi: orgUnits.organizationId })
          .from(orgUnits)
          .where(eq(orgUnits.id, filters.orgUnitId))
          .limit(1)
      )[0]?.oi;
    if (orgIdForUnit) {
      selectedUnitIds = await collectDescendantUnitIds(orgIdForUnit, [filters.orgUnitId]);
      // Filter bypass guard: intersect with scope so client cannot select out-of-scope units
      if (scopeUnitIds) {
        const scopeSet = new Set(scopeUnitIds);
        selectedUnitIds = selectedUnitIds.filter((id) => scopeSet.has(id));
        // Fail-closed: out-of-scope unit selected → return empty
        if (selectedUnitIds.length === 0) return emptyDashboard(true);
      }
    }
  }

  // Final effective unit filter: user-selected (already intersected) or full scope
  const unitIds = selectedUnitIds ?? scopeUnitIds;

  const orgFilter = orgId ? eq(users.organizationId, orgId) : undefined;
  const genderFilter = filters.gender
    ? eq(employeeProfiles.gender, filters.gender)
    : undefined;
  // unitIds is non-empty here (empty cases returned early above)
  const unitFilter =
    unitIds && unitIds.length > 0
      ? inArray(userOrgUnits.orgUnitId, unitIds)
      : undefined;

  const taskUnitFilter =
    unitIds && unitIds.length > 0
      ? inArray(tasks.orgUnitId, unitIds)
      : undefined;

  // Primary join condition for unit lookup
  const primaryUnitJoin = and(
    eq(userOrgUnits.userId, users.id),
    eq(userOrgUnits.isPrimary, true)
  );

  // Date range conditions for event metrics
  const dateCond = (col: Parameters<typeof gte>[0]) =>
    and(gte(col, filters.dateFrom), lte(col, filters.dateTo));

  // Q-56 coarse pre-filter (UB today): born on/before the lowest possible warn age (RM-05: the
  // 5.1.4 concession, 50/45), plus every 5.1.7 row (HR-entered date, no age). The exact rule
  // (birth year / basis) is applied in JS (retirementStatus).
  const now = new Date();
  const today = ubToday(now);
  const femRetirementThresh = yearsBefore(today, MIN_RETIREMENT_AGE.female - RETIREMENT_WARN_YEARS);
  const malRetirementThresh = yearsBefore(today, MIN_RETIREMENT_AGE.male   - RETIREMENT_WARN_YEARS);

  const [
    snapshotRows,
    subtypeRows,
    coversRows,
    havsranCoversRows,
    pendingRows,
    appointedRows,
    dismissedRows,
    registeredRows,
    genderRows,
    birthDateRows,
    byUnitRows,
    educationRows,
    languageRows,
    competencyRows,
    serviceHistoryRows,
    serviceAppointmentRows,
    retirementRows,
    positionTypeRows,
    taskStatsRows,
    topPerformersRows,
    unitTaskRows,
    leaveByTypeRows,
    retiredRows,
    activeLeaveListRows,
    disabilityRows,
  ] = await withOrgOrSystem(orgId, (q) => {
    // One org transaction for the whole dashboard (postgres-js pipelines the queries on it).
    const w = <T,>(fn: (tx: DbClient) => T): T => fn(q);
    return Promise.all([
    // 1. Snapshot: profile status counts (unit+gender filter)
    w((tx) => tx
      .select({
        profileStatus: employeeProfiles.profileStatus,
        isActive: users.isActive,
        // people, not join rows (a user with two primary unit rows counts once)
        cnt: sql<number>`cast(count(distinct ${users.id}) as integer)`,
      })
      .from(users)
      .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(and(orgFilter, genderFilter, unitFilter))
      // Q-13: is_active is part of the definition (calcHeadcount)
      .groupBy(employeeProfiles.profileStatus, users.isActive)),

    // 2. Subtype тус бүрийн идэвхтэй тоо — DISTINCT employee-аар
    //    Нэг хүн 2 subtype-тэй бол тус бүрийн bucket-т нэг удаа тоологдоно
    w((tx) => tx
      .select({
        subtype: employeeAppointments.appointmentSubtype,
        cnt: sql<number>`cast(count(distinct ${employeeAppointments.employeeId}) as integer)`,
      })
      .from(employeeAppointments)
      .innerJoin(employeeProfiles, eq(employeeAppointments.employeeId, employeeProfiles.id))
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employeeAppointments.organizationId, orgId) : undefined,
          eq(employeeAppointments.isCurrent, true),
          genderFilter,
          unitFilter
        )
      )
      .groupBy(employeeAppointments.appointmentSubtype)),

    // 3. Орлон гүйцэтгэх — covers_user_id IS NOT NULL, subtype-аас НЕЗАВИСИМО
    //    "Хэний оронд" гэсэн ойлголт; subtype-ийн тоотой хольж болохгүй
    w((tx) => tx
      .select({
        cnt: sql<number>`cast(count(distinct ${employeeAppointments.employeeId}) as integer)`,
      })
      .from(employeeAppointments)
      .innerJoin(employeeProfiles, eq(employeeAppointments.employeeId, employeeProfiles.id))
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employeeAppointments.organizationId, orgId) : undefined,
          eq(employeeAppointments.isCurrent, true),
          isNotNull(employeeAppointments.coversUserId),
          genderFilter,
          unitFilter
        )
      )),

    // 3b. Хавсран + covers_user_id IS NOT NULL — хүний оронд хавсрансан тоо
    w((tx) => tx
      .select({
        cnt: sql<number>`cast(count(distinct ${employeeAppointments.employeeId}) as integer)`,
      })
      .from(employeeAppointments)
      .innerJoin(employeeProfiles, eq(employeeAppointments.employeeId, employeeProfiles.id))
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employeeAppointments.organizationId, orgId) : undefined,
          eq(employeeAppointments.isCurrent, true),
          eq(employeeAppointments.appointmentSubtype, "havsran"),
          isNotNull(employeeAppointments.coversUserId),
          genderFilter,
          unitFilter
        )
      )),

    // 4. Хүлээгдэж буй хүсэлт (NO unit/gender filter)
    w((tx) => tx
      .select({ cnt: sql<number>`cast(count(*) as integer)` })
      .from(employeeChangeRequests)
      .where(
        and(
          orgId ? eq(employeeChangeRequests.organizationId, orgId) : undefined,
          eq(employeeChangeRequests.status, "pending")
        )
      )),

    // 5. Томилогдсон (unit+gender+date)
    w((tx) => tx
      .select({
        cnt: sql<number>`cast(count(distinct ${employeeAppointments.employeeId}) as integer)`,
      })
      .from(employeeAppointments)
      .innerJoin(employeeProfiles, eq(employeeAppointments.employeeId, employeeProfiles.id))
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employeeAppointments.organizationId, orgId) : undefined,
          dateCond(employeeAppointments.appointedDate),
          genderFilter,
          unitFilter
        )
      )),

    // 6. Чөлөөлөгдсөн (unit+gender+date)
    w((tx) => tx
      .select({
        cnt: sql<number>`cast(count(distinct ${employeeAppointments.employeeId}) as integer)`,
      })
      .from(employeeAppointments)
      .innerJoin(employeeProfiles, eq(employeeAppointments.employeeId, employeeProfiles.id))
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employeeAppointments.organizationId, orgId) : undefined,
          dateCond(employeeAppointments.endDate),
          genderFilter,
          unitFilter
        )
      )),

    // 7. Шинэ бүртгэл (unit+gender+date, by employeeProfiles.createdAt)
    w((tx) => tx
      .select({ cnt: sql<number>`cast(count(*) as integer)` })
      .from(users)
      .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgFilter,
          sql`${employeeProfiles.createdAt}::date BETWEEN ${filters.dateFrom}::date AND ${filters.dateTo}::date`,
          genderFilter,
          unitFilter
        )
      )),

    // 8. Хүйсийн харьцаа (unit шүүгдэнэ, gender filter ХЭРЭГЛЭХГҮЙ — хуваарилалт харуулна)
    w((tx) => tx
      .select({
        gender: employeeProfiles.gender,
        cnt: sql<number>`cast(count(distinct ${users.id}) as integer)`,
      })
      .from(users)
      .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(and(orgFilter, unitFilter, headcountWhere("total"))) // Q-13: current staff only
      .groupBy(employeeProfiles.gender)),

    // 9. Насны бүтэц + profileId (стаж тооцоонд "history-гүй" ажилтан илрүүлэхэд ашиглана)
    w((tx) => tx
      .selectDistinct({
        birthDate: employeeProfiles.birthDate,
        profileId: employeeProfiles.id,
      })
      .from(users)
      .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(and(orgFilter, genderFilter, unitFilter, headcountWhere("total")))),

    // 10. Нэгжийн хуваарилалт (innerJoin — зөвхөн primary unit бүхий ажилчид)
    w((tx) => tx
      .select({
        unitId: orgUnits.id,
        unitName: orgUnits.name,
        cnt: sql<number>`cast(count(distinct ${users.id}) as integer)`,
      })
      .from(users)
      .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .innerJoin(
        userOrgUnits,
        and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true))
      )
      .innerJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
      .where(and(orgFilter, genderFilter, unitFilter, headcountWhere("total")))
      .groupBy(orgUnits.id, orgUnits.name)
      .orderBy(sql`count(distinct ${users.id}) desc`)),

    // 11. Боловсрол — ажилтан тус бүрийн бүх бичлэг (JS дотор хамгийн өндрийг авна)
    w((tx) => tx
      .select({
        employeeId: employeeEducation.employeeId,
        level: employeeEducation.level,
      })
      .from(employeeEducation)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, employeeEducation.employeeId))
      .innerJoin(users, eq(users.id, employeeProfiles.userId))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employeeEducation.organizationId, orgId) : undefined,
          genderFilter,
          unitFilter
        )
      )),

    // 12. Гадаад хэл — language + дундаж чадамжийн түвшин (beginner/intermediate/advanced)
    //   4 ур чадвараас (listening/speaking/reading/writing) хамгийн өндрийг авна
    w((tx) => tx
      .select({
        language: employeeLanguages.language,
        level: sql<string>`CASE
          WHEN ${employeeLanguages.listening}='advanced' OR ${employeeLanguages.speaking}='advanced'
            OR ${employeeLanguages.reading}='advanced' OR ${employeeLanguages.writing}='advanced'
          THEN 'advanced'
          WHEN ${employeeLanguages.listening}='intermediate' OR ${employeeLanguages.speaking}='intermediate'
            OR ${employeeLanguages.reading}='intermediate' OR ${employeeLanguages.writing}='intermediate'
          THEN 'intermediate'
          ELSE 'beginner'
        END`,
        cnt: sql<number>`cast(count(distinct ${employeeLanguages.employeeId}) as integer)`,
      })
      .from(employeeLanguages)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, employeeLanguages.employeeId))
      .innerJoin(users, eq(users.id, employeeProfiles.userId))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employeeLanguages.organizationId, orgId) : undefined,
          genderFilter,
          unitFilter
        )
      )
      .groupBy(
        employeeLanguages.language,
        sql`CASE
          WHEN ${employeeLanguages.listening}='advanced' OR ${employeeLanguages.speaking}='advanced'
            OR ${employeeLanguages.reading}='advanced' OR ${employeeLanguages.writing}='advanced'
          THEN 'advanced'
          WHEN ${employeeLanguages.listening}='intermediate' OR ${employeeLanguages.speaking}='intermediate'
            OR ${employeeLanguages.reading}='intermediate' OR ${employeeLanguages.writing}='intermediate'
          THEN 'intermediate'
          ELSE 'beginner'
        END`
      )),

    // 13. Чадамжийн дундаж оноо
    w((tx) => tx
      .select({
        competencyKey: employeeCompetencies.competencyKey,
        avg: sql<number>`round(avg(${employeeCompetencies.score})::numeric, 2)`,
      })
      .from(employeeCompetencies)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, employeeCompetencies.employeeId))
      .innerJoin(users, eq(users.id, employeeProfiles.userId))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employeeCompetencies.organizationId, orgId) : undefined,
          genderFilter,
          unitFilter
        )
      )
      .groupBy(employeeCompetencies.competencyKey)),

    // 14. Ажилласан хугацаа — employment_history (JS дотор merge)
    w((tx) => tx
      .select({
        employeeId: employmentHistory.employeeId,
        startDate:  employmentHistory.startDate,
        endDate:    employmentHistory.endDate,
        isCurrent:  employmentHistory.isCurrent,
      })
      .from(employmentHistory)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, employmentHistory.employeeId))
      .innerJoin(users, eq(users.id, employeeProfiles.userId))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employmentHistory.organizationId, orgId) : undefined,
          genderFilter,
          unitFilter
        )
      )),

    // 14b. Ажилласан хугацаа — appointments (нийт стаж + байгуулагад)
    w((tx) => tx
      .select({
        employeeId:         employeeAppointments.employeeId,
        appointedDate:      employeeAppointments.appointedDate,
        endDate:            employeeAppointments.endDate,
        isCurrent:          employeeAppointments.isCurrent,
        appointmentSubtype: employeeAppointments.appointmentSubtype,
      })
      .from(employeeAppointments)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, employeeAppointments.employeeId))
      .innerJoin(users, eq(users.id, employeeProfiles.userId))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employeeAppointments.organizationId, orgId) : undefined,
          genderFilter,
          unitFilter
        )
      )),

    // 15. Тэтгэвэрт дөхсөн / хүрсэн ажилтнууд (Q-56): current staff, foreign citizens excluded;
    //   SQL keeps everyone who could be within the warn window, JS applies the birth-year rule.
    w((tx) => tx
      .selectDistinctOn([users.id], {
        userId:    users.id,
        firstName: users.firstName,
        lastName:  users.lastName,
        birthDate: employeeProfiles.birthDate,
        gender:    employeeProfiles.gender,
        unitName:  orgUnits.name,
        pensionBasis:        employeeProfiles.pensionBasis,
        pensionEligibleDate: employeeProfiles.pensionEligibleDate,
      })
      .from(users)
      .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .leftJoin(orgUnits, eq(orgUnits.id, userOrgUnits.orgUnitId))
      .where(
        and(
          orgFilter,
          unitFilter,
          headcountWhere("total"),
          eq(users.isForeign, false),
          or(
            and(
              eq(employeeProfiles.gender, "female"),
              lte(employeeProfiles.birthDate, femRetirementThresh)
            ),
            and(
              eq(employeeProfiles.gender, "male"),
              lte(employeeProfiles.birthDate, malRetirementThresh)
            ),
            eq(employeeProfiles.pensionBasis, "5.1.7")
          )
        )
      )
      .orderBy(users.id)),

    // 16. Албан тушаалын бүтэц (primary позицийн positionType-аар)
    w((tx) => tx
      .select({
        positionType: positions.positionType,
        cnt: sql<number>`cast(count(distinct ${users.id}) as integer)`,
      })
      .from(users)
      .innerJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .innerJoin(
        userOrgUnits,
        and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true))
      )
      .innerJoin(positions, eq(positions.id, userOrgUnits.positionId))
      .where(and(orgFilter, genderFilter, unitFilter, headcountWhere("total")))
      .groupBy(positions.positionType)),

    // 17. Даалгаврын нэгтгэл: интервал + одоогийн snapshot (нэг query, conditional aggregate)
    w((tx) => tx
      .select({
        assignedInPeriod: sql<number>`cast(count(*) filter (where ${tasks.createdAt}::date between ${filters.dateFrom}::date and ${filters.dateTo}::date) as integer)`,
        closedInPeriod:   sql<number>`cast(count(*) filter (where ${tasks.closedAt}::date between ${filters.dateFrom}::date and ${filters.dateTo}::date and ${tasks.status} = 'closed') as integer)`,
        cancelledInPeriod: sql<number>`cast(count(*) filter (where ${tasks.updatedAt}::date between ${filters.dateFrom}::date and ${filters.dateTo}::date and ${tasks.status} = 'cancelled') as integer)`,
        activeNow:        sql<number>`cast(count(*) filter (where ${tasks.status} in ('new','in_progress','returned')) as integer)`,
        inReviewNow:      sql<number>`cast(count(*) filter (where ${tasks.status} = 'submitted') as integer)`,
        overdueNow:       sql<number>`cast(count(*) filter (where ${tasks.dueDate} < now() and ${tasks.status} not in ('closed','cancelled')) as integer)`,
        orgAvgStarRating: sql<number | null>`round(avg(${tasks.starRating}) filter (where ${tasks.closedAt}::date between ${filters.dateFrom}::date and ${filters.dateTo}::date and ${tasks.status} = 'closed')::numeric, 2)`,
      })
      .from(tasks)
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, tasks.assignedTo))
      .where(and(
        orgId ? eq(tasks.organizationId, orgId) : undefined,
        taskUnitFilter,
        genderFilter,
      ))),

    // 18. Топ ажилтнууд — интервалд 2+ хаагдсан + одоор үнэлэгдсэн даалгавар
    w((tx) => tx
      .select({
        userId:         users.id,
        firstName:      users.firstName,
        lastName:       users.lastName,
        unitName:       orgUnits.name,
        closedCount:    sql<number>`cast(count(*) as integer)`,
        avgStarRating:  sql<number>`round(avg(${tasks.starRating})::numeric, 2)`,
      })
      .from(tasks)
      .innerJoin(users, eq(users.id, tasks.assignedTo))
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
      .leftJoin(orgUnits, eq(orgUnits.id, userOrgUnits.orgUnitId))
      .where(and(
        orgId ? eq(tasks.organizationId, orgId) : undefined,
        sql`${tasks.closedAt}::date between ${filters.dateFrom}::date and ${filters.dateTo}::date`,
        eq(tasks.status, "closed"),
        isNotNull(tasks.starRating),
        taskUnitFilter,
        genderFilter,
      ))
      .groupBy(users.id, users.firstName, users.lastName, orgUnits.name)
      .having(sql`count(*) >= 2`)
      .orderBy(sql`avg(${tasks.starRating}) desc`, sql`count(*) desc`)
      .limit(10)),

    // 19. Нэгжийн харьцуулалт — orgUnitId-аар бүлэглэж
    w((tx) => tx
      .select({
        unitId:          orgUnits.id,
        unitName:        orgUnits.name,
        closedCount:     sql<number>`cast(count(*) filter (where ${tasks.closedAt}::date between ${filters.dateFrom}::date and ${filters.dateTo}::date and ${tasks.status} = 'closed') as integer)`,
        avgStarRating:   sql<number | null>`round(avg(${tasks.starRating}) filter (where ${tasks.closedAt}::date between ${filters.dateFrom}::date and ${filters.dateTo}::date and ${tasks.status} = 'closed')::numeric, 2)`,
        overdueCount:    sql<number>`cast(count(*) filter (where ${tasks.dueDate} < now() and ${tasks.status} not in ('closed','cancelled')) as integer)`,
      })
      .from(tasks)
      .innerJoin(orgUnits, eq(orgUnits.id, tasks.orgUnitId))
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, tasks.assignedTo))
      .where(and(
        orgId ? eq(tasks.organizationId, orgId) : undefined,
        taskUnitFilter,
        genderFilter,
      ))
      .groupBy(orgUnits.id, orgUnits.name)),

    // 20. Чөлөөний төрлийн задаргаа (идэвхтэй чөлөө, unit+gender шүүгдэнэ)
    w((tx) => tx
      .select({
        leaveType: employeeLeaves.leaveType,
        cnt: sql<number>`cast(count(*) as integer)`,
      })
      .from(employeeLeaves)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, employeeLeaves.profileId))
      .innerJoin(users, eq(users.id, employeeProfiles.userId))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employeeLeaves.organizationId, orgId) : undefined,
          eq(employeeLeaves.status, "active"),
          genderFilter,
          unitFilter,
        )
      )
      .groupBy(employeeLeaves.leaveType)),

    // 21. Тэтгэвэрт гарсан тоо (интервалд, isInternal=true)
    w((tx) => tx
      .select({ cnt: sql<number>`cast(count(distinct ${employmentHistory.employeeId}) as integer)` })
      .from(employmentHistory)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, employmentHistory.employeeId))
      .innerJoin(users, eq(users.id, employeeProfiles.userId))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .where(
        and(
          orgId ? eq(employmentHistory.organizationId, orgId) : undefined,
          eq(employmentHistory.terminationType, "retired"),
          eq(employmentHistory.isInternal, true),
          dateCond(employmentHistory.endDate),
          genderFilter,
          unitFilter,
        )
      )),

    // 22. Одоо чөлөөтэй ажилтны жагсаалт (max 20, unit+gender шүүгдэнэ)
    w((tx) => tx
      .select({
        userId:          users.id,
        firstName:       users.firstName,
        lastName:        users.lastName,
        unitName:        orgUnits.name,
        leaveType:       employeeLeaves.leaveType,
        startDate:       employeeLeaves.startDate,
        expectedEndDate: employeeLeaves.expectedEndDate,
      })
      .from(employeeLeaves)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, employeeLeaves.profileId))
      .innerJoin(users, eq(users.id, employeeProfiles.userId))
      .leftJoin(userOrgUnits, primaryUnitJoin)
      .leftJoin(orgUnits, eq(orgUnits.id, userOrgUnits.orgUnitId))
      .where(
        and(
          orgId ? eq(employeeLeaves.organizationId, orgId) : undefined,
          eq(employeeLeaves.status, "active"),
          genderFilter,
          unitFilter,
        )
      )
      .orderBy(employeeLeaves.startDate)
      .limit(20)),

    // 23. Хөдөлмөрийн чадвар алдалт (идэвхтэй бичлэг, зөвхөн hr:write).
    //     Түүхий бичлэгийг татаж JS-д disabilityOverlapsYear-ээр шүүнэ (нэг эх сурвалж).
    //     Онош (diseaseName/diseaseCode) СОНГОХГҮЙ — дашбоард дээр харуулахгүй.
    canSeeDisability
      ? w((tx) => tx
          .select({
            userId:     users.id,
            firstName:  users.firstName,
            lastName:   users.lastName,
            unitName:   orgUnits.name,
            employeeId: employeeProfiles.id,
            startDate:  employeeDisabilityRecords.startDate,
            endDate:    employeeDisabilityRecords.endDate,
            percentage: employeeDisabilityRecords.percentage,
          })
          .from(employeeDisabilityRecords)
          .innerJoin(employeeProfiles, eq(employeeProfiles.id, employeeDisabilityRecords.employeeId))
          .innerJoin(users, eq(users.id, employeeProfiles.userId))
          .leftJoin(userOrgUnits, primaryUnitJoin)
          .leftJoin(orgUnits, eq(orgUnits.id, userOrgUnits.orgUnitId))
          .where(
            and(
              orgId ? eq(employeeDisabilityRecords.organizationId, orgId) : undefined,
              genderFilter,
              unitFilter,
            )
          ))
      : Promise.resolve([]),
  ]);
  });

  // ── Snapshot count processing ───────────────────────────────
  const headcount = calcHeadcount(snapshotRows);
  const totalEmployees = headcount.totalEmployees;

  // ── Gender breakdown ────────────────────────────────────────
  const genderMap = new Map(genderRows.map((r) => [r.gender ?? "other", r.cnt]));
  const genderBreakdown = {
    male: genderMap.get("male") ?? 0,
    female: genderMap.get("female") ?? 0,
    other: [...genderMap.entries()]
      .filter(([k]) => k !== "male" && k !== "female")
      .reduce((s, [, v]) => s + v, 0),
  };

  // ── Age groups ──────────────────────────────────────────────
  // allProfileIds: стаж тооцоонд history-гүй ажилтныг илрүүлэхэд ашиглана
  const allProfileIds = new Set(birthDateRows.map((r) => r.profileId));


  const AGE_BUCKETS = ["25 хүртэл", "25-34", "35-44", "45-55", "56+"] as const;
  const ageGroupCounts: Record<string, number> = Object.fromEntries(AGE_BUCKETS.map(k => [k, 0]));
  for (const { birthDate } of birthDateRows) {
    if (!birthDate) continue;
    const age = calcAge(birthDate, today); // UB today
    if (age < 25) ageGroupCounts["25 хүртэл"]++;
    else if (age <= 34) ageGroupCounts["25-34"]++;
    else if (age <= 44) ageGroupCounts["35-44"]++;
    else if (age <= 55) ageGroupCounts["45-55"]++;
    else ageGroupCounts["56+"]++;
  }
  const ageGroups = AGE_BUCKETS.map(label => ({ label, count: ageGroupCounts[label] }));

  // ── Education breakdown ─────────────────────────────────────
  // Ажилтан тус бүрийн хамгийн өндөр боловсролын түвшинг авна
  const eduMap = new Map<string, number>(); // employeeId → highest level index
  for (const { employeeId, level } of educationRows) {
    if (!level) continue;
    const idx = EDUCATION_LEVELS.indexOf(level as (typeof EDUCATION_LEVELS)[number]);
    if (idx === -1) continue;
    const cur = eduMap.get(employeeId) ?? -1;
    if (idx > cur) eduMap.set(employeeId, idx);
  }
  const eduCounts = new Map<string, number>();
  for (const [, idx] of eduMap) {
    const lv = EDUCATION_LEVELS[idx];
    eduCounts.set(lv, (eduCounts.get(lv) ?? 0) + 1);
  }
  const educationBreakdown = EDUCATION_LEVELS.map((level) => ({
    level,
    label: EDUCATION_LEVEL_LABELS[level],
    count: eduCounts.get(level) ?? 0,
  })).filter((e) => e.count > 0);

  // ── Language breakdown (level-ийн задаргаатай) ─────────────
  const langLevelMap = new Map<
    string,
    { beginner: number; intermediate: number; advanced: number }
  >();
  for (const { language, level, cnt } of languageRows) {
    if (!langLevelMap.has(language)) {
      langLevelMap.set(language, { beginner: 0, intermediate: 0, advanced: 0 });
    }
    const entry = langLevelMap.get(language)!;
    if (level === "advanced") entry.advanced += cnt;
    else if (level === "intermediate") entry.intermediate += cnt;
    else entry.beginner += cnt;
  }
  const languageBreakdown = [...langLevelMap.entries()]
    .map(([language, lvl]) => ({
      language,
      ...lvl,
      total: lvl.beginner + lvl.intermediate + lvl.advanced,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  // ── Competency averages ─────────────────────────────────────
  const compMap = new Map(competencyRows.map((r) => [r.competencyKey, Number(r.avg)]));
  const competencyAverages = COMPETENCY_KEYS.map((key) => ({
    key,
    label: COMPETENCY_LABELS[key],
    avg: compMap.get(key) ?? 0,
  }));

  // ── Service duration groups (нийт стаж + байгуулагад) ──────
  // calcServiceDuration-тэй ижил логик:
  //   нийт = history + appointments merge хийж тооцно
  //   байгуулагад = одоогийн (undsen тэргүүлсэн) appointment-ийн appointedDate → өнөөдөр

  // employment_history-г profileId-аар бүлэглэх
  const svcHistMap = new Map<
    string,
    { start: string; end: string | null; isCurrent: boolean }[]
  >();
  for (const row of serviceHistoryRows) {
    if (!svcHistMap.has(row.employeeId)) svcHistMap.set(row.employeeId, []);
    svcHistMap.get(row.employeeId)!.push({
      start: row.startDate,
      end:   row.endDate,
      isCurrent: row.isCurrent,
    });
  }

  // employeeAppointments-г profileId-аар бүлэглэх
  const svcAptMap = new Map<
    string,
    { appointedDate: string; endDate: string | null; isCurrent: boolean; subtype: string | null }[]
  >();
  for (const row of serviceAppointmentRows) {
    if (!svcAptMap.has(row.employeeId)) svcAptMap.set(row.employeeId, []);
    svcAptMap.get(row.employeeId)!.push({
      appointedDate: row.appointedDate,
      endDate:       row.endDate,
      isCurrent:     row.isCurrent,
      subtype:       row.appointmentSubtype,
    });
  }

  function parseD(s: string | null | undefined): Date | null {
    if (!s) return null;
    const d = new Date(s + "T00:00:00");
    return isNaN(d.getTime()) ? null : d;
  }

  function svcBucket(years: number): string {
    if (years <= 5)  return "0-5";
    if (years <= 10) return "6-10";
    if (years <= 20) return "11-20";
    return "21+";
  }

  // org  = байгуулагад N жил ажилласан ажилтны тоо
  // extra = нийт bucket > байгуулагад bucket → "гаднах туршлагатай" ажилтны тоо
  //   (totalBucket !== orgBucket → totalBucket-т extra нэмэгдэнэ)
  const svcOrgBuckets:   Record<string, number> = { "0-5": 0, "6-10": 0, "11-20": 0, "21+": 0 };
  const svcExtraBuckets: Record<string, number> = { "0-5": 0, "6-10": 0, "11-20": 0, "21+": 0 };

  const BUCKET_ORDER = ["0-5", "6-10", "11-20", "21+"];

  for (const profileId of allProfileIds) {
    const history = svcHistMap.get(profileId) ?? [];
    const apts    = svcAptMap.get(profileId)  ?? [];

    // ── Нийт стаж ──
    const allIntervals: { start: Date; end: Date }[] = [];
    for (const h of history) {
      const s = parseD(h.start);
      if (!s) continue;
      const e = h.isCurrent && !h.end ? now : parseD(h.end);
      if (!e || e <= s) continue;
      allIntervals.push({ start: s, end: e });
    }
    for (const a of apts) {
      const s = parseD(a.appointedDate);
      if (!s) continue;
      const e = a.isCurrent && !a.endDate ? now : parseD(a.endDate);
      if (!e || e <= s) continue;
      allIntervals.push({ start: s, end: e });
    }
    const totalYears = Math.floor(mergeAndSumMonths(allIntervals) / 12);
    const totalBucket = svcBucket(totalYears);

    // ── Байгуулагад ──
    const currentApts = apts.filter((a) => a.isCurrent);
    currentApts.sort((a, b) => {
      const aU = a.subtype === "undsen" ? 0 : 1;
      const bU = b.subtype === "undsen" ? 0 : 1;
      if (aU !== bU) return aU - bU;
      return (a.appointedDate ?? "").localeCompare(b.appointedDate ?? "");
    });
    const primaryApt = currentApts[0];
    let orgYears = 0;
    if (primaryApt?.appointedDate) {
      const s = parseD(primaryApt.appointedDate);
      if (s) orgYears = Math.floor(monthsBetween(s, now) / 12);
    }
    const orgBucket = svcBucket(orgYears);
    svcOrgBuckets[orgBucket]++;

    // Нийт bucket нь байгуулагадаас өндөр бол extra нэмнэ
    if (BUCKET_ORDER.indexOf(totalBucket) > BUCKET_ORDER.indexOf(orgBucket)) {
      svcExtraBuckets[totalBucket]++;
    }
  }

  const serviceGroups = ["0-5", "6-10", "11-20", "21+"].map((label) => ({
    label,
    org:   svcOrgBuckets[label],
    extra: svcExtraBuckets[label],
  }));

  // ── Retirement approaching ──────────────────────────────────
  const retirementApproaching = retirementRows
    .flatMap((r) => {
      // 5.1.7 needs no birth date (HR-entered date)
      const st = retirementStatus(r.gender, r.birthDate, today, { basis: r.pensionBasis, eligibleDate: r.pensionEligibleDate });
      if (!st) return [];
      return [{
        userId:         r.userId,
        firstName:      r.firstName,
        lastName:       r.lastName,
        age:            r.birthDate ? calcAge(r.birthDate, today) : null,
        unitName:       r.unitName ?? null,
        gender:         r.gender ?? "other",
        status:         st.status,
        retirementDate: st.date,
        basis:          st.basis,
      }];
    })
    .sort((a, b) => a.retirementDate.localeCompare(b.retirementDate));

  // ── Position type breakdown ─────────────────────────────────
  const positionTypeBreakdown = positionTypeRows
    .filter((r) => r.positionType)
    .map((r) => ({
      type:  r.positionType!,
      label: POSITION_TYPE_LABELS[r.positionType as keyof typeof POSITION_TYPE_LABELS] ?? r.positionType!,
      count: r.cnt,
    }));

  // ── Task stats ─────────────────────────────────────────────
  const ts = taskStatsRows[0];
  const taskStats = {
    assignedInPeriod:  ts?.assignedInPeriod  ?? 0,
    closedInPeriod:    ts?.closedInPeriod    ?? 0,
    cancelledInPeriod: ts?.cancelledInPeriod ?? 0,
    activeNow:         ts?.activeNow         ?? 0,
    inReviewNow:       ts?.inReviewNow       ?? 0,
    overdueNow:        ts?.overdueNow        ?? 0,
    orgAvgStarRating:  ts?.orgAvgStarRating != null ? Number(ts.orgAvgStarRating) : null,
  };

  const topPerformers = topPerformersRows.map((p) => ({
    userId:        p.userId,
    firstName:     p.firstName,
    lastName:      p.lastName,
    unitName:      p.unitName ?? null,
    closedCount:   p.closedCount,
    avgStarRating: Number(p.avgStarRating),
  }));

  const unitTaskComparison = unitTaskRows
    .map((u) => ({
      unitId:        u.unitId,
      unitName:      u.unitName,
      closedCount:   u.closedCount,
      avgStarRating: u.avgStarRating != null ? Number(u.avgStarRating) : null,
      overdueCount:  u.overdueCount,
    }))
    .sort((a, b) => b.closedCount - a.closedCount);

  // ── Leave breakdown ─────────────────────────────────────────
  const leaveByType = leaveByTypeRows.map((r) => ({
    leaveType: r.leaveType,
    label: LEAVE_TYPE_LABELS[r.leaveType as keyof typeof LEAVE_TYPE_LABELS] ?? r.leaveType,
    count: r.cnt,
  }));

  const activeLeaveList = activeLeaveListRows.map((r) => ({
    userId:          r.userId,
    firstName:       r.firstName,
    lastName:        r.lastName,
    unitName:        r.unitName ?? null,
    leaveType:       r.leaveType,
    startDate:       r.startDate,
    expectedEndDate: r.expectedEndDate ?? null,
  }));

  // ── Хөдөлмөрийн чадвар алдалт (идэвхтэй) ─────────────────────
  // TZ-safe: одоогийн жилийг Asia/Ulaanbaatar-аар. disabilityOverlapsYear pure функцээр шүүнэ.
  const disabilityYear = Number(
    ubToday().slice(0, 4),
  );
  // Нэг ажилтанд олон идэвхтэй бичлэг байвал сүүлд эхэлсэн (startDate max)-ыг үзүүлнэ.
  const disabilityByEmp = new Map<string, (typeof disabilityRows)[number]>();
  for (const r of disabilityRows) {
    if (!disabilityOverlapsYear(r.startDate, r.endDate, disabilityYear)) continue;
    const existing = disabilityByEmp.get(r.employeeId);
    if (!existing || r.startDate > existing.startDate) disabilityByEmp.set(r.employeeId, r);
  }
  const disabilityList = [...disabilityByEmp.values()]
    .map((r) => ({
      userId:     r.userId,
      firstName:  r.firstName,
      lastName:   r.lastName,
      unitName:   r.unitName ?? null,
      percentage: r.percentage ?? null,
      endDate:    r.endDate ?? null,
    }))
    .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "mn"));
  const disabilityActiveCount = disabilityList.length;

  // Subtype-г тоолно (DISTINCT employee тус бүрийн subtype-д)
  const subtypeCounts: Record<string, number> = {};
  for (const subtype of APPOINTMENT_SUBTYPES) subtypeCounts[subtype] = 0;
  for (const row of subtypeRows) {
    if (row.subtype) subtypeCounts[row.subtype] = row.cnt;
  }

  return {
    totalEmployees,
    activeEmployees:   headcount.activeEmployees,
    onLeaveEmployees:  headcount.onLeaveEmployees,
    archivedEmployees: headcount.archivedEmployees,
    subtypeCounts,
    coversCount:        coversRows[0]?.cnt       ?? 0,
    havsranCoversCount: havsranCoversRows[0]?.cnt ?? 0,
    pendingRequests: pendingRows[0]?.cnt ?? 0,
    appointedInPeriod:  appointedRows[0]?.cnt    ?? 0,
    dismissedInPeriod:  dismissedRows[0]?.cnt    ?? 0,
    newlyRegistered:    registeredRows[0]?.cnt   ?? 0,
    genderBreakdown,
    ageGroups,
    byUnit: byUnitRows.map((r) => ({
      unitId:   r.unitId,
      unitName: r.unitName,
      count:    r.cnt,
    })),
    educationBreakdown,
    languageBreakdown,
    competencyAverages,
    serviceGroups,
    retirementApproaching,
    positionTypeBreakdown,
    leaveByType,
    retiredInPeriod: retiredRows[0]?.cnt ?? 0,
    activeLeaveList,
    disabilityActiveCount,
    disabilityList,
    taskStats,
    topPerformers,
    unitTaskComparison,
    isScopedView: isScoped,
  };
}

/**
 * Unit filter options. `for`: which permission pair grants it — the HR dashboard (hr:read / :unit) or
 * the children register (children:read / :unit; a role with only children:read:unit has no hr:read).
 */
export async function getHrOrgUnitsForFilter(forTab: "hr" | "children" = "hr") {
  const [orgKey, unitKey] = forTab === "children"
    ? (["children:read", "children:read:unit"] as const)
    : (["hr:read", "hr:read:unit"] as const);
  const { session, grantedKeys } = await requireAnyPermission([orgKey, unitKey]);
  const superAdmin = await isSuperAdmin(session.user.id);
  if (superAdmin) return [];
  const orgId = await getSessionOrgId();
  const isScoped = !grantedKeys.includes(orgKey) && grantedKeys.includes(unitKey);

  let unitsData: { id: string; name: string }[];
  if (isScoped) {
    const scopeIds = await getUnitScopeIds(session.user.id, orgId);
    if (scopeIds.length === 0) return [];
    unitsData = await db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(and(eq(orgUnits.organizationId, orgId), inArray(orgUnits.id, scopeIds)))
      .orderBy(orgUnits.orderIndex, orgUnits.name);
  } else {
    unitsData = await db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(eq(orgUnits.organizationId, orgId))
      .orderBy(orgUnits.orderIndex, orgUnits.name);
  }

  if (unitsData.length === 0) return [];

  const unitIds = unitsData.map((u) => u.id);
  const countRows = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      orgUnitId: userOrgUnits.orgUnitId,
      cnt: sql<number>`COUNT(DISTINCT ${userOrgUnits.userId})::int`,
    })
    .from(userOrgUnits)
    .innerJoin(
      employeeProfiles,
      and(
        eq(employeeProfiles.userId, userOrgUnits.userId),
        eq(employeeProfiles.organizationId, orgId),
        eq(employeeProfiles.profileStatus, "active"),
      ),
    )
    .innerJoin(users, and(eq(users.id, userOrgUnits.userId), eq(users.isActive, true)))
    .where(inArray(userOrgUnits.orgUnitId, unitIds))
    .groupBy(userOrgUnits.orgUnitId));

  const countMap = new Map(countRows.map((r) => [r.orgUnitId, r.cnt]));
  return unitsData.map((u) => ({ ...u, count: countMap.get(u.id) ?? 0 }));
}
