"use server";

import { revalidatePath } from "next/cache";
import { eq, and, max, not, inArray, isNull, isNotNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { withOrg, withOrgOrSystem } from "@/db/with-org";
import {
  employmentHistory,
  employeeAppointments,
  employeeProfiles,
  employeeLeaves,
  userOrgUnits,
  orgUnits,
  positions,
  organizations,
  users,
} from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin, assertMayManageUser } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import {
  employmentHistorySchema,
  appointmentSchema,
  terminateSchema,
  startLeaveSchema,
  returnFromLeaveSchema,
  transferSchema,
  changePositionSchema,
} from "@/lib/validators/employee-employment";
import type { EmployeeLeave } from "@/db/schema";
import { allInOrg } from "@/server/queries/same-org";
import { deactivateDeparted, notifyHandover } from "@/server/jobs/departures";
import { formatShortName } from "@/lib/utils/format-short-name";
import { zodFieldErrors, actionErrorMessage } from "./types";
import type { ActionResult } from "./types";

// ── Internal helpers ──────────────────────────────────────────

async function resolveProfile(profileId: string, orgId: string | null) {
  const [row] = await withOrgOrSystem(orgId, (tx) => tx
    .select({ orgId: employeeProfiles.organizationId, userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, profileId))
    .limit(1));
  return row ?? null;
}

async function getReadScope() {
  const session = await requirePermission("hr:read");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();
  return { orgId };
}

async function getWriteScope() {
  const session = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();
  return { orgId, actorId: session.user.id, actorName: session.user.name ?? null };
}

function isAuthorized(profileOrgId: string, sessionOrgId: string | null) {
  return sessionOrgId === null || profileOrgId === sessionOrgId;
}

/** HR-006: the unit / position being assigned must belong to the employee's org. Error message or null. */
async function checkUnitPositionInOrg(
  orgId: string,
  orgUnitId: string | null | undefined,
  positionId: string | null | undefined,
): Promise<string | null> {
  if (!(await allInOrg(orgUnits, orgUnitId, orgId))) return "Нэгж энэ байгууллагад харьяалагддаггүй.";
  if (!(await allInOrg(positions, positionId, orgId))) return "Албан тушаал энэ байгууллагад харьяалагддаггүй.";
  return null;
}

// Subtypes that can coexist with a primary appointment (don't displace it)
import { PRIMARY_SUBTYPES, COVER_SUBTYPES, isPrimarySubtype } from "@/lib/hr/appointment-subtype";
import { StaleStateError } from "@/lib/state-guard";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * HR-005: point the user's primary unit at orgUnitId (null = no primary unit).
 * The manager flag survives when the unit stays the same (position change, edit); a move to a
 * different unit does not make the person that unit's manager.
 */
async function setPrimaryUnit(tx: Tx, userId: string, orgUnitId: string | null, positionId: string | null) {
  const old = await tx
    .select({ orgUnitId: userOrgUnits.orgUnitId, isManager: userOrgUnits.isManager })
    .from(userOrgUnits)
    .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isPrimary, true)))
    .for("update");
  const keepManager = !!orgUnitId && old.some((o) => o.orgUnitId === orgUnitId && o.isManager);
  await tx.delete(userOrgUnits).where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isPrimary, true)));
  if (orgUnitId) {
    await tx.insert(userOrgUnits).values({ userId, orgUnitId, positionId, isPrimary: true, isManager: keepManager });
  }
}

/**
 * HR-011 (decision 1a): re-hire = a new current primary appointment on an archived profile.
 * The profile becomes active again; users.is_active stays HR's manual step (4.2).
 */
async function reactivateIfArchived(tx: Tx, profileId: string) {
  await tx
    .update(employeeProfiles)
    .set({ profileStatus: "active", updatedAt: new Date() })
    .where(and(eq(employeeProfiles.id, profileId), eq(employeeProfiles.profileStatus, "archive")));
}

/** HR-017: end a current appointment exactly once (a double submit finds it already ended). */
async function endCurrentAppointment(tx: Tx, appointmentId: string, profileId: string, endDate: string) {
  const [ended] = await tx
    .update(employeeAppointments)
    .set({ isCurrent: false, endDate, updatedAt: new Date() })
    .where(and(
      eq(employeeAppointments.id, appointmentId),
      eq(employeeAppointments.employeeId, profileId),
      eq(employeeAppointments.isCurrent, true),
    ))
    .returning({ id: employeeAppointments.id });
  if (!ended) throw new StaleStateError("Томилгоо аль хэдийн өөрчлөгдсөн байна. Хуудсыг шинэчилнэ үү.");
}

// ─────────────────────────────────────────────────────────────
// ORG UNIT + POSITION LISTS (for appointment form selects)
// ─────────────────────────────────────────────────────────────

export async function listOrgUnitsForHr(organizationId?: string) {
  const { orgId } = await getReadScope();
  const effectiveOrgId = orgId ?? organizationId;
  if (!effectiveOrgId) return [];
  return db
    .select({ id: orgUnits.id, name: orgUnits.name })
    .from(orgUnits)
    .where(and(eq(orgUnits.organizationId, effectiveOrgId), eq(orgUnits.isActive, true)))
    .orderBy(orgUnits.name);
}

export async function listPositionsForHr(organizationId?: string) {
  const { orgId } = await getReadScope();
  const effectiveOrgId = orgId ?? organizationId;
  if (!effectiveOrgId) return [];
  return db
    .select({ id: positions.id, name: positions.name, orgUnitId: positions.orgUnitId, positionType: positions.positionType })
    .from(positions)
    .where(eq(positions.organizationId, effectiveOrgId))
    .orderBy(positions.name);
}

export async function getOrgNameForHr(organizationId?: string): Promise<string> {
  const { orgId } = await getReadScope();
  const effectiveOrgId = orgId ?? organizationId;
  if (!effectiveOrgId) return "";
  const [row] = await db
    .select({ name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, effectiveOrgId))
    .limit(1);
  return row?.name ?? "";
}

// ─────────────────────────────────────────────────────────────
// INTERNAL HELPERS FOR APPOINTMENT ACTIONS
// ─────────────────────────────────────────────────────────────

async function buildHistoryNames(
  profileOrgId: string,
  orgUnitId: string | null | undefined,
  positionId: string | null | undefined,
) {
  const [orgRow] = await db
    .select({ name: organizations.name, category: organizations.category })
    .from(organizations)
    .where(eq(organizations.id, profileOrgId))
    .limit(1);

  let unitName: string | null = null;
  let positionName: string | null = null;
  let positionType: string | null = null;

  if (orgUnitId) {
    const [r] = await db.select({ name: orgUnits.name }).from(orgUnits).where(eq(orgUnits.id, orgUnitId)).limit(1);
    unitName = r?.name ?? null;
  }
  if (positionId) {
    const [r] = await db
      .select({ name: positions.name, positionType: positions.positionType })
      .from(positions)
      .where(eq(positions.id, positionId))
      .limit(1);
    positionName = r?.name ?? null;
    positionType = r?.positionType ?? null;
  }

  return {
    organizationName: orgRow?.name ?? "",
    unitName,
    positionName:     positionName ?? "",
    orgCategory:      orgRow?.category ?? null,
    positionType,
  };
}

async function nextHistoryOrderIndex(profileId: string, orgId: string) {
  const [row] = await withOrg(orgId, (tx) => tx
    .select({ m: max(employmentHistory.orderIndex) })
    .from(employmentHistory)
    .where(eq(employmentHistory.employeeId, profileId)));
  return (row?.m ?? -1) + 1;
}

async function nextAppointmentOrderIndex(profileId: string, orgId: string) {
  const [row] = await withOrg(orgId, (tx) => tx
    .select({ m: max(employeeAppointments.orderIndex) })
    .from(employeeAppointments)
    .where(eq(employeeAppointments.employeeId, profileId)));
  return (row?.m ?? -1) + 1;
}

// ─────────────────────────────────────────────────────────────
// EMPLOYMENT HISTORY
// ─────────────────────────────────────────────────────────────

export async function listEmploymentHistory(employeeProfileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(employeeProfileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  return withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employmentHistory)
    .where(eq(employmentHistory.employeeId, employeeProfileId))
    .orderBy(employmentHistory.startDate, employmentHistory.orderIndex));
}

export async function upsertEmploymentHistory(
  employeeProfileId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { orgId, actorId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const parsed = employmentHistorySchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { id, ...data } = parsed.data;

    if (id) {
      // Одоогийн болгох үед өмнөхийг clear хийнэ
      if (data.isCurrent) {
        await withOrg(profile.orgId, (tx) => tx
          .update(employmentHistory)
          .set({ isCurrent: false, updatedAt: new Date() })
          .where(and(
            eq(employmentHistory.employeeId, employeeProfileId),
            eq(employmentHistory.isCurrent, true),
          )));
      }
      await withOrg(profile.orgId, (tx) => tx
        .update(employmentHistory)
        .set({ ...data, updatedAt: new Date() })
        .where(and(
          eq(employmentHistory.id, id),
          eq(employmentHistory.employeeId, employeeProfileId),
        )));
      revalidatePath(`/hr/${profile.userId}`);
      if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны ажлын туршлагын мэдээллийг шинэчиллээ.`, link: "/my-profile" });
      return { ok: true, data: { id } };
    }

    if (data.isCurrent) {
      await withOrg(profile.orgId, (tx) => tx
        .update(employmentHistory)
        .set({ isCurrent: false, updatedAt: new Date() })
        .where(and(
          eq(employmentHistory.employeeId, employeeProfileId),
          eq(employmentHistory.isCurrent, true),
        )));
    }

    const [maxRow] = await withOrg(profile.orgId, (tx) => tx
      .select({ m: max(employmentHistory.orderIndex) })
      .from(employmentHistory)
      .where(eq(employmentHistory.employeeId, employeeProfileId)));
    const orderIndex = (maxRow?.m ?? -1) + 1;

    const [inserted] = await withOrg(profile.orgId, (tx) => tx
      .insert(employmentHistory)
      .values({ ...data, employeeId: employeeProfileId, organizationId: profile.orgId, orderIndex })
      .returning({ id: employmentHistory.id }));

    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны ажлын туршлагын мэдээллийг шинэчиллээ.`, link: "/my-profile" });
    return { ok: true, data: { id: inserted.id } };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function deleteEmploymentHistory(
  id: string,
  employeeProfileId: string,
): Promise<ActionResult> {
  try {
    const { orgId, actorId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005
    await withOrg(profile.orgId, (tx) => tx
      .delete(employmentHistory)
      .where(and(
        eq(employmentHistory.id, id),
        eq(employmentHistory.employeeId, employeeProfileId),
      )));
    void writeAuditLog({
      organizationId: profile.orgId,
      actorUserId:    actorId,
      action:         "employment_history.deleted",
      targetType:     "employee_profile",
      targetId:       employeeProfileId,
      summary:        "Ажлын түүхийн бичлэг устгагдлаа",
      metadata:       { historyId: id },
    });
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны ажлын туршлагын мэдээллийг шинэчиллээ.`, link: "/my-profile" });
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// APPOINTMENTS
// ─────────────────────────────────────────────────────────────

export async function listAppointments(employeeProfileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(employeeProfileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  const coveredEp = alias(employeeProfiles, "covered_ep");
  const coveredUs = alias(users, "covered_us");

  return withOrg(profile.orgId, (tx) => tx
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
    .leftJoin(orgUnits,    eq(employeeAppointments.orgUnitId,  orgUnits.id))
    .leftJoin(positions,   eq(employeeAppointments.positionId, positions.id))
    .leftJoin(coveredEp,   eq(employeeAppointments.coversUserId, coveredEp.id))
    .leftJoin(coveredUs,   eq(coveredEp.userId, coveredUs.id))
    .where(and(
      eq(employeeAppointments.employeeId, employeeProfileId),
      eq(employeeAppointments.isCurrent, true),
    ))
    .orderBy(employeeAppointments.appointedDate, employeeAppointments.orderIndex));
}

export type AppointmentWithNames = Awaited<ReturnType<typeof listAppointments>>[number];

export async function upsertAppointment(
  employeeProfileId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { orgId, actorId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const parsed = appointmentSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { id, ...data } = parsed.data;

    // Verify coversUserId belongs to the same org (defense-in-depth; client list is already scoped)
    if (data.coversUserId) {
      const coveredProfile = await resolveProfile(data.coversUserId, orgId);
      if (!coveredProfile || coveredProfile.orgId !== profile.orgId) {
        return { ok: false, error: "Орлох хүн буруу байна." };
      }
    }
    const fkError = await checkUnitPositionInOrg(profile.orgId, data.orgUnitId, data.positionId);
    if (fkError) return { ok: false, error: fkError };

    const existingPrimaryCondition = and(
      eq(employeeAppointments.employeeId, employeeProfileId),
      eq(employeeAppointments.isCurrent, true),
      or(
        isNull(employeeAppointments.appointmentSubtype),
        inArray(employeeAppointments.appointmentSubtype, [...PRIMARY_SUBTYPES]),
      ),
    );

    const txResult = await withOrg(profile.orgId, async (tx) => {
      if (id) {
        const [oldApt] = await tx
          .select({ isCurrent: employeeAppointments.isCurrent, appointmentSubtype: employeeAppointments.appointmentSubtype })
          .from(employeeAppointments)
          .where(and(eq(employeeAppointments.id, id), eq(employeeAppointments.employeeId, employeeProfileId)))
          .limit(1);
        const wasCurrent    = oldApt?.isCurrent ?? false;
        const oldWasPrimary = wasCurrent && isPrimarySubtype(oldApt?.appointmentSubtype);

        // Засварлахдаа: одоогийн биш байсан томилгоог үндсэн болгох гэж байвал давхардал шалгана
        if (data.isCurrent && !wasCurrent && isPrimarySubtype(data.appointmentSubtype)) {
          const [conflict] = await tx
            .select({ id: employeeAppointments.id })
            .from(employeeAppointments)
            .where(and(existingPrimaryCondition, not(eq(employeeAppointments.id, id))))
            .limit(1);
          if (conflict) {
            return { ok: false as const, error: "Аль хэдийн идэвхтэй үндсэн томилгоо байна. Шинэ томилгоо нэмэхийн өмнө одоогийн томилгоог Чөлөөлөх эсвэл Шилжүүлэх үйлдлээр дуусгавар болгоно уу." };
          }
        }

        await tx
          .update(employeeAppointments)
          .set({ ...data, updatedAt: new Date() })
          .where(and(
            eq(employeeAppointments.id, id),
            eq(employeeAppointments.employeeId, employeeProfileId),
          ));

        if (profile.userId) {
          const newIsPrimary = data.isCurrent && isPrimarySubtype(data.appointmentSubtype);
          if (newIsPrimary) {
            await setPrimaryUnit(tx, profile.userId, data.orgUnitId ?? null, data.positionId ?? null);
            if (!wasCurrent) await reactivateIfArchived(tx, employeeProfileId);
          } else if (oldWasPrimary) {
            await setPrimaryUnit(tx, profile.userId, null, null);
          }
        }

        return { ok: true as const, data: { id } };
      }

      // Шинэ үндсэн томилгоо оруулахдаа давхардал шалгана
      if (data.isCurrent && isPrimarySubtype(data.appointmentSubtype)) {
        const [conflict] = await tx
          .select({ id: employeeAppointments.id })
          .from(employeeAppointments)
          .where(existingPrimaryCondition)
          .limit(1);
        if (conflict) {
          return { ok: false as const, error: "Аль хэдийн идэвхтэй үндсэн томилгоо байна. Шинэ томилгоо нэмэхийн өмнө одоогийн томилгоог Чөлөөлөх эсвэл Шилжүүлэх үйлдлээр дуусгавар болгоно уу." };
        }
      }

      const [maxRow] = await tx
        .select({ m: max(employeeAppointments.orderIndex) })
        .from(employeeAppointments)
        .where(eq(employeeAppointments.employeeId, employeeProfileId));
      const orderIndex = (maxRow?.m ?? -1) + 1;

      const [inserted] = await tx
        .insert(employeeAppointments)
        .values({ ...data, employeeId: employeeProfileId, organizationId: profile.orgId, orderIndex })
        .returning({ id: employeeAppointments.id });

      if (data.isCurrent && isPrimarySubtype(data.appointmentSubtype)) {
        if (profile.userId) await setPrimaryUnit(tx, profile.userId, data.orgUnitId ?? null, data.positionId ?? null);
        await reactivateIfArchived(tx, employeeProfileId);
      }

      return { ok: true as const, data: { id: inserted.id } };
    });

    if (!txResult.ok) return txResult;
    void writeAuditLog({
      organizationId: profile.orgId,
      actorUserId:    actorId,
      action:         id ? "appointment.updated" : "appointment.created",
      targetType:     "employee_profile",
      targetId:       employeeProfileId,
      summary:        id ? "Томилгоо засагдлаа" : "Томилгоо нэмэгдлээ",
      metadata:       { appointmentId: txResult.data.id, subtype: data.appointmentSubtype ?? null, isCurrent: data.isCurrent },
    });
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны томилгооны мэдээллийг шинэчиллээ.`, link: "/my-profile" });
    return txResult;
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function deleteAppointment(
  id: string,
  employeeProfileId: string,
): Promise<ActionResult> {
  try {
    const { orgId, actorId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    // HR-005 / HR-017: one transaction; only a current *primary* appointment owns the primary unit
    // (deleting a havsran / tur_orlon appointment keeps the person's own unit and manager flag)
    await withOrg(profile.orgId, async (tx) => {
      const [apt] = await tx
        .delete(employeeAppointments)
        .where(and(
          eq(employeeAppointments.id, id),
          eq(employeeAppointments.employeeId, employeeProfileId),
        ))
        .returning({ isCurrent: employeeAppointments.isCurrent, subtype: employeeAppointments.appointmentSubtype });

      if (apt?.isCurrent && isPrimarySubtype(apt.subtype) && profile.userId) {
        await setPrimaryUnit(tx, profile.userId, null, null);
      }
    });

    void writeAuditLog({
      organizationId: profile.orgId,
      actorUserId:    actorId,
      action:         "appointment.deleted",
      targetType:     "employee_profile",
      targetId:       employeeProfileId,
      summary:        "Томилгоо устгагдлаа",
      metadata:       { appointmentId: id },
    });
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны томилгооны мэдээллийг шинэчиллээ.`, link: "/my-profile" });
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// APPOINTMENT TRANSITION ACTIONS
// ─────────────────────────────────────────────────────────────

export async function terminateEmployment(
  profileId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { orgId, actorId } = await getWriteScope();
    const profile = await resolveProfile(profileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const parsed = terminateSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { appointmentId, terminationType, endDate, endOrderNo, reason } = parsed.data;

    const [apt] = await withOrg(profile.orgId, (tx) => tx
      .select({
        orgUnitId:     employeeAppointments.orgUnitId,
        positionId:    employeeAppointments.positionId,
        appointedDate: employeeAppointments.appointedDate,
        orderNo:       employeeAppointments.orderNo,
        subtype:       employeeAppointments.appointmentSubtype,
      })
      .from(employeeAppointments)
      .where(and(
        eq(employeeAppointments.id, appointmentId),
        eq(employeeAppointments.employeeId, profileId),
        eq(employeeAppointments.isCurrent, true),
      ))
      .limit(1));

    if (!apt) return { ok: false, error: "Идэвхтэй томилгоо олдсонгүй." };

    const names = await buildHistoryNames(profile.orgId, apt.orgUnitId, apt.positionId);
    const histIdx = await nextHistoryOrderIndex(profileId, profile.orgId);

    const archived = await withOrg(profile.orgId, async tx => {
      // Close any active leave — terminated employee's leave ends on the termination date
      await tx
        .update(employeeLeaves)
        .set({ status: "ended", actualEndDate: endDate, updatedAt: new Date() })
        .where(and(
          eq(employeeLeaves.profileId, profileId),
          eq(employeeLeaves.status, "active"),
        ));

      // HR-017: a double submit finds the appointment already ended (no second history row)
      await endCurrentAppointment(tx, appointmentId, profileId, endDate);

      await tx.insert(employmentHistory).values({
        employeeId:       profileId,
        organizationId:   profile.orgId,
        organizationName: names.organizationName,
        unitName:         names.unitName,
        positionName:     names.positionName,
        positionCategory: names.orgCategory ?? null,
        positionType:     names.positionType ?? null,
        startDate:        apt.appointedDate ?? undefined,
        startOrderNo:     apt.orderNo ?? undefined,
        endDate,
        endOrderNo:       endOrderNo ?? null,
        reason:           reason ?? null,
        terminationType,
        isCurrent:        false,
        isInternal:       true,
        orderIndex:       histIdx,
      });

      // Archive profile only when no other isCurrent appointments remain
      const [otherActive] = await tx
        .select({ id: employeeAppointments.id })
        .from(employeeAppointments)
        .where(and(
          eq(employeeAppointments.employeeId, profileId),
          eq(employeeAppointments.isCurrent, true),
        ))
        .limit(1);

      if (!otherActive) {
        await tx
          .update(employeeProfiles)
          .set({ profileStatus: "archive", updatedAt: new Date() })
          .where(eq(employeeProfiles.id, profileId));
      }

      // The primary unit belongs to the primary appointment: ending a havsran / tur_orlon one in the
      // same unit must not remove it. Someone leaving altogether loses it either way.
      if (profile.userId) {
        if (isPrimarySubtype(apt.subtype) || !otherActive) await setPrimaryUnit(tx, profile.userId, null, null);
        if (apt.orgUnitId) {
          await tx.delete(userOrgUnits).where(and(
            eq(userOrgUnits.userId, profile.userId),
            eq(userOrgUnits.orgUnitId, apt.orgUnitId),
            eq(userOrgUnits.isPrimary, false),
          ));
        }
      }
      return !otherActive;
    });

    void writeAuditLog({
      organizationId: profile.orgId,
      actorUserId:    actorId,
      action:         "appointment.terminated",
      targetType:     "employee_profile",
      targetId:       profileId,
      summary:        "Томилгоо дуусгавар болж, ажлаас чөлөөлөгдлөө",
      metadata:       { archived },
    });
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны томилгооны мэдээллийг шинэчиллээ.`, link: "/my-profile" });
    // Q-35 / HR-003: handover list to the unit's managers (HR when none); access ends on the
    // day after the departure date (D-30) — at once when that is already past, otherwise by the daily sweep.
    // Only when the person actually leaves (no other current appointment); a failed immediate
    // deactivation never undoes the committed termination — the daily sweep retries it.
    if (profile.userId && archived) {
      const [person] = await db.select({ lastName: users.lastName, firstName: users.firstName }).from(users).where(eq(users.id, profile.userId)).limit(1);
      const [actor] = await db.select({ lastName: users.lastName, firstName: users.firstName }).from(users).where(eq(users.id, actorId)).limit(1);
      void notifyHandover({
        orgId: profile.orgId,
        userId: profile.userId,
        personName: person ? formatShortName(person.lastName, person.firstName) : "Ажилтан",
        orgUnitId: apt.orgUnitId ?? null,
        actorName: actor ? formatShortName(actor.lastName, actor.firstName) : null,
      });
      await deactivateDeparted(profile.orgId, [profile.userId])
        .catch((e) => console.error("[departures] immediate deactivation failed:", e));
    }
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function dismissAppointment(
  profileId: string,
  input: unknown,
): Promise<ActionResult> {
  return terminateEmployment(profileId, input);
}

export async function transferAppointment(
  profileId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { orgId, actorId } = await getWriteScope();
    const profile = await resolveProfile(profileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const parsed = transferSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { appointmentId, endDate, endOrderNo, newOrgUnitId, newPositionId, newAppointedDate, newOrderNo, newSubtype } = parsed.data;
    const fkError = await checkUnitPositionInOrg(profile.orgId, newOrgUnitId, newPositionId);
    if (fkError) return { ok: false, error: fkError };

    const [apt] = await withOrg(profile.orgId, (tx) => tx
      .select({
        orgUnitId:     employeeAppointments.orgUnitId,
        positionId:    employeeAppointments.positionId,
        appointedDate: employeeAppointments.appointedDate,
        orderNo:       employeeAppointments.orderNo,
        subtype:       employeeAppointments.appointmentSubtype,
      })
      .from(employeeAppointments)
      .where(and(
        eq(employeeAppointments.id, appointmentId),
        eq(employeeAppointments.employeeId, profileId),
        eq(employeeAppointments.isCurrent, true),
      ))
      .limit(1));

    if (!apt) return { ok: false, error: "Идэвхтэй томилгоо олдсонгүй." };

    const names = await buildHistoryNames(profile.orgId, apt.orgUnitId, apt.positionId);
    const histIdx = await nextHistoryOrderIndex(profileId, profile.orgId);
    const aptIdx  = await nextAppointmentOrderIndex(profileId, profile.orgId);

    await withOrg(profile.orgId, async tx => {
      await endCurrentAppointment(tx, appointmentId, profileId, endDate);

      await tx.insert(employmentHistory).values({
        employeeId:       profileId,
        organizationId:   profile.orgId,
        organizationName: names.organizationName,
        unitName:         names.unitName,
        positionName:     names.positionName,
        positionCategory: names.orgCategory ?? null,
        positionType:     names.positionType ?? null,
        startDate:        apt.appointedDate ?? undefined,
        startOrderNo:     apt.orderNo ?? undefined,
        endDate,
        endOrderNo:       endOrderNo ?? null,
        isCurrent:        false,
        isInternal:       true,
        orderIndex:       histIdx,
      });

      await tx.insert(employeeAppointments).values({
        employeeId:         profileId,
        organizationId:     profile.orgId,
        appointmentType:    "tomilgoo",
        appointmentSubtype: newSubtype ?? null,
        orgUnitId:          newOrgUnitId ?? null,
        positionId:         newPositionId ?? null,
        appointedDate:      newAppointedDate,
        orderNo:            newOrderNo ?? null,
        isCurrent:          true,
        orderIndex:         aptIdx,
      });

      if (profile.userId) {
        if (isPrimarySubtype(newSubtype)) {
          await setPrimaryUnit(tx, profile.userId, newOrgUnitId ?? null, newPositionId ?? null);
        } else if (isPrimarySubtype(apt.subtype)) {
          await setPrimaryUnit(tx, profile.userId, null, null);
        }
      }
    });

    void writeAuditLog({
      organizationId: profile.orgId,
      actorUserId:    actorId,
      action:         "appointment.transferred",
      targetType:     "employee_profile",
      targetId:       profileId,
      summary:        "Өөр нэгж/албан тушаалд шилжүүллээ",
      metadata:       { appointmentId, newOrgUnitId: newOrgUnitId ?? null, newPositionId: newPositionId ?? null },
    });
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны томилгооны мэдээллийг шинэчиллээ.`, link: "/my-profile" });
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// LEAVE ACTIONS
// ─────────────────────────────────────────────────────────────

export async function getActiveLeave(profileId: string): Promise<EmployeeLeave | null> {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return null;

  const [row] = await withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeLeaves)
    .where(and(
      eq(employeeLeaves.profileId, profileId),
      eq(employeeLeaves.status, "active"),
    ))
    .limit(1));
  return row ?? null;
}

export async function startLeave(
  profileId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { orgId, actorId, actorName } = await getWriteScope();
    const profile = await resolveProfile(profileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const parsed = startLeaveSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { appointmentId, leaveType, startDate, expectedEndDate, orderNo, orderDate, orderFileUrl, reason } = parsed.data;

    let validationError: string | null = null;

    await withOrg(profile.orgId, async tx => {
      const [profileRow] = await tx
        .select({ profileStatus: employeeProfiles.profileStatus })
        .from(employeeProfiles)
        .where(eq(employeeProfiles.id, profileId))
        .limit(1);

      if (!profileRow) { validationError = "Ажилтны профайл олдсонгүй."; return; }
      if (profileRow.profileStatus === "archive") { validationError = "Архивласан ажилтанд чөлөө олгох боломжгүй."; return; }
      if (profileRow.profileStatus === "on_leave") { validationError = "Ажилтан аль хэдийн чөлөөтэй байна."; return; }

      const [apt] = await tx
        .select({ id: employeeAppointments.id })
        .from(employeeAppointments)
        .where(and(
          eq(employeeAppointments.id, appointmentId),
          eq(employeeAppointments.employeeId, profileId),
          eq(employeeAppointments.isCurrent, true),
        ))
        .limit(1);

      if (!apt) { validationError = "Идэвхтэй томилгоо олдсонгүй."; return; }

      await tx.insert(employeeLeaves).values({
        organizationId:  profile.orgId,
        profileId,
        appointmentId,
        leaveType,
        startDate,
        expectedEndDate: expectedEndDate ?? null,
        orderNo:         orderNo ?? null,
        orderDate:       orderDate ?? null,
        orderFileUrl:    orderFileUrl ?? null,
        reason:          reason ?? null,
        status:          "active",
      });

      await tx
        .update(employeeProfiles)
        .set({ profileStatus: "on_leave", updatedAt: new Date() })
        .where(eq(employeeProfiles.id, profileId));
    });

    if (validationError) return { ok: false, error: validationError };

    // HR-015 (8.7): leave start is audited (status change active -> on_leave).
    void writeAuditLog({
      organizationId: profile.orgId,
      actorUserId:    actorId,
      actorName,
      action:         "employee.leave_started",
      targetType:     "employee_profile",
      targetId:       profileId,
      summary:        "Ажилтан чөлөө авсан (on_leave)",
      metadata:       { leaveType, startDate, expectedEndDate: expectedEndDate ?? null, appointmentId },
    });
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Чөлөө баталгаажлаа", body: (actor: string) => `[${actor}] таны чөлөөг баталгаажуулсан байна.`, link: "/my-profile" });
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function returnFromLeave(
  profileId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { orgId, actorId, actorName } = await getWriteScope();
    const profile = await resolveProfile(profileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const parsed = returnFromLeaveSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { leaveId, actualEndDate, orderNo, terminateSubstituteApptId } = parsed.data;

    // Pre-fetch substitute info before transaction if needed
    let subData: {
      employeeId: string;
      userId: string | null;
      orgUnitId: string | null;
      positionId: string | null;
      appointedDate: string | null;
      orderNo: string | null;
      subtype: string | null;
      names: Awaited<ReturnType<typeof buildHistoryNames>>;
      histIdx: number;
    } | null = null;

    if (terminateSubstituteApptId) {
      const [subApt] = await withOrg(profile.orgId, (tx) => tx
        .select({
          employeeId:         employeeAppointments.employeeId,
          orgUnitId:          employeeAppointments.orgUnitId,
          positionId:         employeeAppointments.positionId,
          appointedDate:      employeeAppointments.appointedDate,
          aptOrderNo:         employeeAppointments.orderNo,
          appointmentSubtype: employeeAppointments.appointmentSubtype,
        })
        .from(employeeAppointments)
        .where(and(
          eq(employeeAppointments.id, terminateSubstituteApptId),
          eq(employeeAppointments.isCurrent, true),
          eq(employeeAppointments.coversUserId, profileId),
        ))
        .limit(1));

      if (subApt) {
        const [subProfile] = await withOrg(profile.orgId, (tx) => tx
          .select({ userId: employeeProfiles.userId })
          .from(employeeProfiles)
          .where(eq(employeeProfiles.id, subApt.employeeId))
          .limit(1));
        const names   = await buildHistoryNames(profile.orgId, subApt.orgUnitId, subApt.positionId);
        const histIdx = await nextHistoryOrderIndex(subApt.employeeId, profile.orgId);
        subData = {
          employeeId:    subApt.employeeId,
          userId:        subProfile?.userId ?? null,
          orgUnitId:     subApt.orgUnitId,
          positionId:    subApt.positionId,
          appointedDate: subApt.appointedDate,
          orderNo:       subApt.aptOrderNo,
          subtype:       subApt.appointmentSubtype,
          names,
          histIdx,
        };
      }
    }

    let leaveValidationError: string | null = null;

    await withOrg(profile.orgId, async tx => {
      const [leave] = await tx
        .select({ id: employeeLeaves.id })
        .from(employeeLeaves)
        .where(and(
          eq(employeeLeaves.id, leaveId),
          eq(employeeLeaves.profileId, profileId),
          eq(employeeLeaves.status, "active"),
        ))
        .limit(1);

      if (!leave) { leaveValidationError = "Идэвхтэй чөлөөний бүртгэл олдсонгүй."; return; }

      await tx
        .update(employeeLeaves)
        .set({ actualEndDate, orderNo: orderNo ?? null, status: "ended", updatedAt: new Date() })
        .where(eq(employeeLeaves.id, leaveId));

      // Restore to active only when no other active leaves remain
      const [otherLeave] = await tx
        .select({ id: employeeLeaves.id })
        .from(employeeLeaves)
        .where(and(
          eq(employeeLeaves.profileId, profileId),
          eq(employeeLeaves.status, "active"),
        ))
        .limit(1);

      if (!otherLeave) {
        await tx
          .update(employeeProfiles)
          .set({ profileStatus: "active", updatedAt: new Date() })
          .where(eq(employeeProfiles.id, profileId));
      }

      // Terminate substitute appointment if requested
      if (terminateSubstituteApptId && subData) {
        // Re-verify inside tx to close the TOCTOU window (appointment may have been ended concurrently)
        const [stillActive] = await tx
          .select({ id: employeeAppointments.id })
          .from(employeeAppointments)
          .where(and(
            eq(employeeAppointments.id, terminateSubstituteApptId),
            eq(employeeAppointments.isCurrent, true),
          ))
          .limit(1);

        if (stillActive) {
          await tx
            .update(employeeAppointments)
            .set({ isCurrent: false, endDate: actualEndDate, updatedAt: new Date() })
            .where(eq(employeeAppointments.id, terminateSubstituteApptId));

          // Q-37: a hunii_oron_tur hire's only job ends when the absent person returns → they
          // leave (archived + a termination row, so the Q-35/D-30 departure sweep ends access).
          // Someone who still holds another current appointment just loses this one.
          const [otherCurrent] = await tx
            .select({ id: employeeAppointments.id })
            .from(employeeAppointments)
            .where(and(eq(employeeAppointments.employeeId, subData.employeeId), eq(employeeAppointments.isCurrent, true)))
            .limit(1);
          const leaves = subData.subtype === "hunii_oron_tur" && !otherCurrent;
          if (leaves) {
            await tx
              .update(employeeProfiles)
              .set({ profileStatus: "archive", updatedAt: new Date() })
              .where(eq(employeeProfiles.id, subData.employeeId));
          }

          await tx.insert(employmentHistory).values({
            employeeId:       subData.employeeId,
            organizationId:   profile.orgId,
            organizationName: subData.names.organizationName,
            unitName:         subData.names.unitName,
            positionName:     subData.names.positionName,
            positionCategory: subData.names.orgCategory ?? null,
            positionType:     subData.names.positionType ?? null,
            startDate:        subData.appointedDate ?? actualEndDate,
            startOrderNo:     subData.orderNo ?? null,
            endDate:          actualEndDate,
            terminationType:  leaves ? "dismissed" : null,
            reason:           leaves ? "Орлож байсан ажилтан ажилдаа эргэн орсон" : null,
            isCurrent:        false,
            isInternal:       true,
            orderIndex:       subData.histIdx,
          });

          // Only remove userOrgUnits for primary subtypes (secondary appointments don't write there)
          if (subData.userId && subData.orgUnitId && isPrimarySubtype(subData.subtype)) {
            await tx.delete(userOrgUnits).where(and(
              eq(userOrgUnits.userId, subData.userId),
              eq(userOrgUnits.orgUnitId, subData.orgUnitId),
            ));
          }
        }
      }
    });

    if (leaveValidationError) return { ok: false, error: leaveValidationError };

    // HR-015 (8.7): return from leave is audited (on_leave -> active).
    void writeAuditLog({
      organizationId: profile.orgId,
      actorUserId:    actorId,
      actorName,
      action:         "employee.leave_returned",
      targetType:     "employee_profile",
      targetId:       profileId,
      summary:        "Ажилтан чөлөөнөөс ажилдаа эргэн орсон",
      metadata:       { substituteAppointmentEnded: Boolean(subData) },
    });
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Ажилдаа эргэн оролоо", body: (actor: string) => `[${actor}] таны чөлөөг дуусгавар болгон ажилдаа эргэн орсноор бүртгэлд тэмдэглэлээ.`, link: "/my-profile" });
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function changePositionAppointment(
  profileId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { orgId, actorId } = await getWriteScope();
    const profile = await resolveProfile(profileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const parsed = changePositionSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { appointmentId, appointedDate, endOrderNo, newPositionId, newOrderNo, newSubtype } = parsed.data;
    const fkError = await checkUnitPositionInOrg(profile.orgId, null, newPositionId);
    if (fkError) return { ok: false, error: fkError };

    const [apt] = await withOrg(profile.orgId, (tx) => tx
      .select({
        orgUnitId:     employeeAppointments.orgUnitId,
        positionId:    employeeAppointments.positionId,
        appointedDate: employeeAppointments.appointedDate,
        orderNo:       employeeAppointments.orderNo,
        subtype:       employeeAppointments.appointmentSubtype,
      })
      .from(employeeAppointments)
      .where(and(
        eq(employeeAppointments.id, appointmentId),
        eq(employeeAppointments.employeeId, profileId),
        eq(employeeAppointments.isCurrent, true),
      ))
      .limit(1));

    if (!apt) return { ok: false, error: "Идэвхтэй томилгоо олдсонгүй." };

    const names = await buildHistoryNames(profile.orgId, apt.orgUnitId, apt.positionId);
    const histIdx = await nextHistoryOrderIndex(profileId, profile.orgId);
    const aptIdx  = await nextAppointmentOrderIndex(profileId, profile.orgId);

    await withOrg(profile.orgId, async tx => {
      await endCurrentAppointment(tx, appointmentId, profileId, appointedDate);

      await tx.insert(employmentHistory).values({
        employeeId:       profileId,
        organizationId:   profile.orgId,
        organizationName: names.organizationName,
        unitName:         names.unitName,
        positionName:     names.positionName,
        positionCategory: names.orgCategory ?? null,
        positionType:     names.positionType ?? null,
        startDate:        apt.appointedDate ?? undefined,
        startOrderNo:     apt.orderNo ?? undefined,
        endDate:          appointedDate,
        endOrderNo:       endOrderNo ?? null,
        isCurrent:        false,
        isInternal:       true,
        orderIndex:       histIdx,
      });

      await tx.insert(employeeAppointments).values({
        employeeId:         profileId,
        organizationId:     profile.orgId,
        appointmentType:    "tomilgoo",
        appointmentSubtype: newSubtype ?? null,
        orgUnitId:          apt.orgUnitId ?? null,
        positionId:         newPositionId ?? null,
        appointedDate:      appointedDate,
        orderNo:            newOrderNo ?? null,
        isCurrent:          true,
        orderIndex:         aptIdx,
      });

      if (profile.userId && apt.orgUnitId) {
        if (isPrimarySubtype(newSubtype)) {
          await setPrimaryUnit(tx, profile.userId, apt.orgUnitId, newPositionId ?? null);
        } else if (isPrimarySubtype(apt.subtype)) {
          await setPrimaryUnit(tx, profile.userId, null, null);
        }
      }
    });

    void writeAuditLog({
      organizationId: profile.orgId,
      actorUserId:    actorId,
      action:         "appointment.position_changed",
      targetType:     "employee_profile",
      targetId:       profileId,
      summary:        "Албан тушаал өөрчлөгдлөө",
      metadata:       { appointmentId, newPositionId: newPositionId ?? null },
    });
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны томилгооны мэдээллийг шинэчиллээ.`, link: "/my-profile" });
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// SUBSTITUTE HELPERS
// ─────────────────────────────────────────────────────────────

// Тухайн нэгж+тушаалд чөлөөтэй (on_leave) хүний жагсаалт — орлох томилгоо нэмэхэд
export async function getOnLeaveCandidates(
  profileId: string,
  orgUnitId: string,
  positionId: string,
): Promise<{ profileId: string; lastName: string; firstName: string }[]> {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  // Аль хэдийн хэн нэгэн орлож байгаа ажилтны profileId-уудыг sub-query-аар авна
  return withOrg(profile.orgId, (tx) => {
   const alreadyCoveredSubquery = tx
    .select({ coveredId: employeeAppointments.coversUserId })
    .from(employeeAppointments)
    .where(and(
      eq(employeeAppointments.organizationId, profile.orgId),
      eq(employeeAppointments.isCurrent, true),
      isNotNull(employeeAppointments.coversUserId),
    ));

   return tx
    .select({
      profileId: employeeProfiles.id,
      lastName:  users.lastName,
      firstName: users.firstName,
    })
    .from(employeeProfiles)
    .innerJoin(users, eq(employeeProfiles.userId, users.id))
    .innerJoin(
      employeeAppointments,
      and(
        eq(employeeAppointments.employeeId, employeeProfiles.id),
        eq(employeeAppointments.isCurrent, true),
        eq(employeeAppointments.orgUnitId, orgUnitId),
        eq(employeeAppointments.positionId, positionId),
      ),
    )
    .where(and(
      eq(employeeProfiles.organizationId, profile.orgId),
      eq(employeeProfiles.profileStatus, "on_leave"),
      // Аль хэдийн орлогч томилгоотой ажилтныг харуулахгүй
      not(inArray(employeeProfiles.id, alreadyCoveredSubquery)),
    ));
  });
}

// Тухайн хүнийг орлож байгаа идэвхтэй орлогч томилгоонууд
export async function getActiveSubstitutes(coveredProfileId: string): Promise<{
  appointmentId:        string;
  substituteProfileId:  string;
  substituteLastName:   string;
  substituteFirstName:  string;
  orgUnitId:            string | null;
  positionId:           string | null;
  subtype:              string | null;
}[]> {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(coveredProfileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  return withOrg(profile.orgId, (tx) => tx
    .select({
      appointmentId:       employeeAppointments.id,
      substituteProfileId: employeeProfiles.id,
      substituteLastName:  users.lastName,
      substituteFirstName: users.firstName,
      orgUnitId:           employeeAppointments.orgUnitId,
      positionId:          employeeAppointments.positionId,
      subtype:             employeeAppointments.appointmentSubtype,
    })
    .from(employeeAppointments)
    .innerJoin(employeeProfiles, eq(employeeAppointments.employeeId, employeeProfiles.id))
    .innerJoin(users, eq(employeeProfiles.userId, users.id))
    .where(and(
      eq(employeeAppointments.coversUserId, coveredProfileId),
      eq(employeeAppointments.isCurrent, true),
      inArray(employeeAppointments.appointmentSubtype, [...COVER_SUBTYPES]), // HR-007: only stand-in subtypes
    )));
}

export type SubstituteInfo = Awaited<ReturnType<typeof getActiveSubstitutes>>[number];
