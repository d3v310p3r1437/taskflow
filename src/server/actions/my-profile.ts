"use server";

import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { withOrg } from "@/db/with-org";
import { privateStorage, validateUpload, UPLOAD_PRESETS } from "@/lib/storage";
import { registerUpload, attachUploads } from "@/lib/storage/registry";
import {
  users,
  employeeProfiles,
  employeeEducation,
  employeeTrainings,
  employeeCompetencies,
  employeeLanguages,
  employmentHistory,
  employeeAppointments,
  employeeLeaves,
  employeeFamily,
  employeeMilitary,
  employeeAwards,
  employeeLegalRecords,
  employeeWorks,
  employeeChildren,
  employeeDisabilityRecords,
  orgUnits,
  positions,
  COMPETENCY_KEYS,
} from "@/db/schema";
import type { CompetencyKey } from "@/db/schema";
import { requireSession, allowWhileGated, getSessionOrgId } from "@/lib/rbac";
import type { ActionResult } from "./types";
import type { CompetencyEntry } from "./employee-details";
import type { AppointmentWithNames } from "./employee-employment";

// ── Auth helper ───────────────────────────────────────────────

async function getOwnProfileId(): Promise<{ profileId: string; userId: string } | null> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const userId = session.user.id;

  const [row] = await withOrg(orgId, (tx) => tx
    .select({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.userId, userId))
    .limit(1));

  if (!row) return null;
  return { profileId: row.id, userId };
}

// ── Full profile data for /my-profile ─────────────────────────

export async function getMyFullEmployeeData() {
  allowWhileGated("self"); // AUTH-009: usable while gated
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const userId = session.user.id;

  // Get user + profile in one query
  const [row] = await withOrg(orgId, (tx) => tx
    .select({
      id:              users.id,
      organizationId:  users.organizationId,
      lastName:        users.lastName,
      firstName:       users.firstName,
      registerNo:      users.registerNo,
      isForeign:       users.isForeign,
      foreignDocumentNumber: users.foreignDocumentNumber,
      phone:           users.phone,
      email:           users.email,
      avatarUrl:       users.avatarUrl,
      isActive:        users.isActive,
      profileId:                   employeeProfiles.id,
      clanName:                    employeeProfiles.clanName,
      citizenship:                 employeeProfiles.citizenship,
      gender:                      employeeProfiles.gender,
      birthDate:                   employeeProfiles.birthDate,
      ethnicity:                   employeeProfiles.ethnicity,
      birthProvince:               employeeProfiles.birthProvince,
      birthSum:                    employeeProfiles.birthSum,
      permanentAddress:            employeeProfiles.permanentAddress,
      permanentLat:                employeeProfiles.permanentLat,
      permanentLng:                employeeProfiles.permanentLng,
      temporaryAddress:            employeeProfiles.temporaryAddress,
      phone2:                      employeeProfiles.phone2,
      emergencyContactName:        employeeProfiles.emergencyContactName,
      emergencyContactRelation:    employeeProfiles.emergencyContactRelation,
      emergencyContactPhone:       employeeProfiles.emergencyContactPhone,
      maritalStatus:               employeeProfiles.maritalStatus,
      socialInsuranceNo:           employeeProfiles.socialInsuranceNo,
      profileStatus:               employeeProfiles.profileStatus,
      profilePhotoUrl:             employeeProfiles.photoUrl,
      hideBirthday:                employeeProfiles.hideBirthday,
    })
    .from(users)
    .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1));

  if (!row) return null;
  if (!row.profileId) return { employee: row, noProfile: true as const };

  const profileId = row.profileId;

  // Competencies with assessedBy name
  const compRows = await withOrg(orgId, (tx) => tx
    .select({
      id:            employeeCompetencies.id,
      competencyKey: employeeCompetencies.competencyKey,
      score:         employeeCompetencies.score,
      assessedDate:  employeeCompetencies.assessedDate,
      assessedByLastName:  users.lastName,
      assessedByFirstName: users.firstName,
    })
    .from(employeeCompetencies)
    .leftJoin(users, eq(employeeCompetencies.assessedBy, users.id))
    .where(eq(employeeCompetencies.employeeId, profileId)));

  const compByKey = Object.fromEntries(compRows.map(r => [r.competencyKey, r]));
  const competencies: CompetencyEntry[] = COMPETENCY_KEYS.map((key: CompetencyKey) => {
    const r = compByKey[key];
    return {
      id: r?.id ?? null,
      competencyKey: key,
      score: r?.score ?? null,
      assessedDate: r?.assessedDate ?? null,
      assessedByName: r
        ? `${r.assessedByLastName ?? ""} ${r.assessedByFirstName ?? ""}`.trim() || null
        : null,
    };
  });

  // Appointments with unit/position names + covered person name
  const coveredEp = alias(employeeProfiles, "covered_ep");
  const coveredUs = alias(users, "covered_us");
  const appointments: AppointmentWithNames[] = await withOrg(orgId, (tx) => tx
    .select({
      id:                   employeeAppointments.id,
      employeeId:           employeeAppointments.employeeId,
      organizationId:       employeeAppointments.organizationId,
      appointmentType:      employeeAppointments.appointmentType,
      appointmentSubtype:   employeeAppointments.appointmentSubtype,
      orgUnitId:            employeeAppointments.orgUnitId,
      positionId:           employeeAppointments.positionId,
      rankOrTitle:          employeeAppointments.rankOrTitle,
      appointedDate:        employeeAppointments.appointedDate,
      orderNo:              employeeAppointments.orderNo,
      orderDate:            employeeAppointments.orderDate,
      endDate:              employeeAppointments.endDate,
      isCurrent:            employeeAppointments.isCurrent,
      coversUserId:         employeeAppointments.coversUserId,
      orderFileUrl:         employeeAppointments.orderFileUrl,
      orderIndex:           employeeAppointments.orderIndex,
      createdAt:            employeeAppointments.createdAt,
      updatedAt:            employeeAppointments.updatedAt,
      unitName:             orgUnits.name,
      positionName:         positions.name,
      coversUserLastName:   coveredUs.lastName,
      coversUserFirstName:  coveredUs.firstName,
    })
    .from(employeeAppointments)
    .leftJoin(orgUnits,   eq(employeeAppointments.orgUnitId,  orgUnits.id))
    .leftJoin(positions,  eq(employeeAppointments.positionId, positions.id))
    .leftJoin(coveredEp,  eq(employeeAppointments.coversUserId, coveredEp.id))
    .leftJoin(coveredUs,  eq(coveredEp.userId, coveredUs.id))
    .where(eq(employeeAppointments.employeeId, profileId))
    .orderBy(employeeAppointments.appointedDate, employeeAppointments.orderIndex));

  const [
    educations,
    trainings,
    languages,
    historyRows,
    activeLeaveRow,
    familyItems,
    military,
    awards,
    legalRecords,
    works,
    children,
  ] = await Promise.all([
    withOrg(orgId, (tx) => tx.select().from(employeeEducation).where(eq(employeeEducation.employeeId, profileId)).orderBy(employeeEducation.orderIndex)),
    withOrg(orgId, (tx) => tx.select().from(employeeTrainings).where(eq(employeeTrainings.employeeId, profileId)).orderBy(employeeTrainings.orderIndex)),
    withOrg(orgId, (tx) => tx.select().from(employeeLanguages).where(eq(employeeLanguages.employeeId, profileId)).orderBy(employeeLanguages.orderIndex)),
    withOrg(orgId, (tx) => tx.select().from(employmentHistory).where(eq(employmentHistory.employeeId, profileId)).orderBy(employmentHistory.startDate, employmentHistory.orderIndex)),
    withOrg(orgId, (tx) => tx.select().from(employeeLeaves).where(and(eq(employeeLeaves.profileId, profileId), eq(employeeLeaves.status, "active"))).limit(1).then(r => r[0] ?? null)),
    withOrg(orgId, (tx) => tx.select().from(employeeFamily).where(eq(employeeFamily.employeeId, profileId)).orderBy(employeeFamily.orderIndex)),
    withOrg(orgId, (tx) => tx.select().from(employeeMilitary).where(eq(employeeMilitary.employeeId, profileId)).limit(1).then(r => r[0] ?? null)),
    withOrg(orgId, (tx) => tx.select().from(employeeAwards).where(eq(employeeAwards.employeeId, profileId)).orderBy(employeeAwards.orderIndex)),
    withOrg(orgId, (tx) => tx.select().from(employeeLegalRecords).where(eq(employeeLegalRecords.employeeId, profileId)).orderBy(employeeLegalRecords.orderIndex)),
    withOrg(orgId, (tx) => tx.select().from(employeeWorks).where(eq(employeeWorks.employeeId, profileId)).orderBy(employeeWorks.orderIndex)),
    withOrg(orgId, (tx) => tx.select().from(employeeChildren).where(eq(employeeChildren.employeeId, profileId)).orderBy(employeeChildren.birthDate, employeeChildren.createdAt)),
  ]);

  return {
    employee: row,
    noProfile: false as const,
    profileId,
    educations,
    trainings,
    competencies,
    languages,
    employmentHistory: historyRows,
    appointments,
    activeLeave: activeLeaveRow,
    familyItems,
    military,
    awards,
    legalRecords,
    works,
    children,
  };
}

// ── Upload own profile photo ───────────────────────────────────

export async function uploadMyPhoto(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const userId = session.user.id;

    const [profile] = await withOrg(orgId, (tx) => tx
      .select({ id: employeeProfiles.id, organizationId: employeeProfiles.organizationId })
      .from(employeeProfiles)
      .where(eq(employeeProfiles.userId, userId))
      .limit(1));

    if (!profile) return { ok: false, error: "Таны хувийн хэрэг олдсонгүй" };

    const file = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: UPLOAD_PRESETS.photo });
    if (!check.ok) return { ok: false, error: check.error };

    const { url } = await privateStorage.uploadFile(
      file!, `${profile.organizationId}/employee-photos`, { ext: check.file.ext },
    );
    await registerUpload({ url, uploaderId: userId, fileName: check.file.safeName, mimeType: check.file.mime, sizeBytes: check.file.size });

    await withOrg(orgId, async (tx) => {
      await tx
        .update(employeeProfiles)
        .set({ photoUrl: url, updatedAt: new Date() })
        .where(eq(employeeProfiles.id, profile.id));
      await attachUploads(tx, orgId, { type: "employee_profile", id: profile.id }, { urls: [url] });
      await tx
        .update(users)
        .set({ image: url, avatarUrl: url, updatedAt: new Date() })
        .where(eq(users.id, userId));
    });

    revalidatePath("/my-profile");
    revalidatePath("/", "layout");
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа" };
  }
}

// ── updateHideBirthday ────────────────────────────────────────

export async function updateHideBirthday(hide: boolean): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    const own = await getOwnProfileId();
    const orgId = await getSessionOrgId();
    if (!own) return { ok: false, error: "Таны хувийн хэрэг олдсонгүй." };

    await withOrg(orgId, (tx) => tx
      .update(employeeProfiles)
      .set({ hideBirthday: hide, updatedAt: new Date() })
      .where(eq(employeeProfiles.id, own.profileId)));

    revalidatePath("/my-profile");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Тохиргоо хадгалахад алдаа гарлаа." };
  }
}
