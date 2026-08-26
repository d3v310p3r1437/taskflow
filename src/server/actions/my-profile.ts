"use server";

import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { privateStorage } from "@/lib/storage";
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
import { requireSession } from "@/lib/rbac";
import type { ActionResult } from "./types";
import type { CompetencyEntry } from "./employee-details";
import type { AppointmentWithNames } from "./employee-employment";

// ── Auth helper ───────────────────────────────────────────────

async function getOwnProfileId(): Promise<{ profileId: string; userId: string } | null> {
  const session = await requireSession();
  const userId = session.user.id;

  const [row] = await db
    .select({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.userId, userId))
    .limit(1);

  if (!row) return null;
  return { profileId: row.id, userId };
}

// ── Full profile data for /my-profile ─────────────────────────

export async function getMyFullEmployeeData() {
  const session = await requireSession();
  const userId = session.user.id;

  // Get user + profile in one query
  const [row] = await db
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
    .limit(1);

  if (!row) return null;
  if (!row.profileId) return { employee: row, noProfile: true as const };

  const profileId = row.profileId;

  // Competencies with assessedBy name
  const compRows = await db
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
    .where(eq(employeeCompetencies.employeeId, profileId));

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
  const appointments: AppointmentWithNames[] = await db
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
    .orderBy(employeeAppointments.appointedDate, employeeAppointments.orderIndex);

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
    db.select().from(employeeEducation).where(eq(employeeEducation.employeeId, profileId)).orderBy(employeeEducation.orderIndex),
    db.select().from(employeeTrainings).where(eq(employeeTrainings.employeeId, profileId)).orderBy(employeeTrainings.orderIndex),
    db.select().from(employeeLanguages).where(eq(employeeLanguages.employeeId, profileId)).orderBy(employeeLanguages.orderIndex),
    db.select().from(employmentHistory).where(eq(employmentHistory.employeeId, profileId)).orderBy(employmentHistory.startDate, employmentHistory.orderIndex),
    db.select().from(employeeLeaves).where(and(eq(employeeLeaves.profileId, profileId), eq(employeeLeaves.status, "active"))).limit(1).then(r => r[0] ?? null),
    db.select().from(employeeFamily).where(eq(employeeFamily.employeeId, profileId)).orderBy(employeeFamily.orderIndex),
    db.select().from(employeeMilitary).where(eq(employeeMilitary.employeeId, profileId)).limit(1).then(r => r[0] ?? null),
    db.select().from(employeeAwards).where(eq(employeeAwards.employeeId, profileId)).orderBy(employeeAwards.orderIndex),
    db.select().from(employeeLegalRecords).where(eq(employeeLegalRecords.employeeId, profileId)).orderBy(employeeLegalRecords.orderIndex),
    db.select().from(employeeWorks).where(eq(employeeWorks.employeeId, profileId)).orderBy(employeeWorks.orderIndex),
    db.select().from(employeeChildren).where(eq(employeeChildren.employeeId, profileId)).orderBy(employeeChildren.birthDate, employeeChildren.createdAt),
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

const IMG_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;

export async function uploadMyPhoto(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    const session = await requireSession();
    const userId = session.user.id;

    const [profile] = await db
      .select({ id: employeeProfiles.id, organizationId: employeeProfiles.organizationId })
      .from(employeeProfiles)
      .where(eq(employeeProfiles.userId, userId))
      .limit(1);

    if (!profile) return { ok: false, error: "Таны хувийн хэрэг олдсонгүй" };

    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Зураг сонгоогүй байна" };
    if (file.size > MAX_BYTES) return { ok: false, error: "Зургийн хэмжээ 5MB-аас хэтрэхгүй байх ёстой" };
    if (!IMG_TYPES.includes(file.type)) return { ok: false, error: "Зөвхөн зураг файл (JPG/PNG/WebP) зөвшөөрнө" };

    const { url } = await privateStorage.uploadFile(file, `${profile.organizationId}/employee-photos`);

    await db.transaction(async (tx) => {
      await tx
        .update(employeeProfiles)
        .set({ photoUrl: url, updatedAt: new Date() })
        .where(eq(employeeProfiles.id, profile.id));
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
  try {
    const own = await getOwnProfileId();
    if (!own) return { ok: false, error: "Таны хувийн хэрэг олдсонгүй." };

    await db
      .update(employeeProfiles)
      .set({ hideBirthday: hide, updatedAt: new Date() })
      .where(eq(employeeProfiles.id, own.profileId));

    revalidatePath("/my-profile");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Тохиргоо хадгалахад алдаа гарлаа." };
  }
}
