"use server";

import { revalidatePath } from "next/cache";
import { eq, and, max } from "drizzle-orm";
import { db } from "@/db";
import {
  employmentHistory,
  employeeAppointments,
  employeeProfiles,
  orgUnits,
  positions,
} from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";
import {
  employmentHistorySchema,
  appointmentSchema,
} from "@/lib/validators/employee-employment";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Internal helpers ──────────────────────────────────────────

async function resolveProfile(profileId: string) {
  const [row] = await db
    .select({ orgId: employeeProfiles.organizationId, userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, profileId))
    .limit(1);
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
  return { orgId };
}

function isAuthorized(profileOrgId: string, sessionOrgId: string | null) {
  return sessionOrgId === null || profileOrgId === sessionOrgId;
}

// ─────────────────────────────────────────────────────────────
// ORG UNIT + POSITION LISTS (for appointment form selects)
// ─────────────────────────────────────────────────────────────

export async function listOrgUnitsSimple(employeeProfileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(employeeProfileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  return db
    .select({ id: orgUnits.id, name: orgUnits.name })
    .from(orgUnits)
    .where(eq(orgUnits.organizationId, profile.orgId))
    .orderBy(orgUnits.name);
}

export async function listPositionsSimple(employeeProfileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(employeeProfileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  return db
    .select({ id: positions.id, name: positions.name, orgUnitId: positions.orgUnitId })
    .from(positions)
    .where(eq(positions.organizationId, profile.orgId))
    .orderBy(positions.name);
}

// ─────────────────────────────────────────────────────────────
// EMPLOYMENT HISTORY
// ─────────────────────────────────────────────────────────────

export async function listEmploymentHistory(employeeProfileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(employeeProfileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  return db
    .select()
    .from(employmentHistory)
    .where(eq(employmentHistory.employeeId, employeeProfileId))
    .orderBy(employmentHistory.startDate, employmentHistory.orderIndex);
}

export async function upsertEmploymentHistory(
  employeeProfileId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { orgId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }

    const parsed = employmentHistorySchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { id, ...data } = parsed.data;

    if (id) {
      // Одоогийн болгох үед өмнөхийг clear хийнэ
      if (data.isCurrent) {
        await db
          .update(employmentHistory)
          .set({ isCurrent: false, updatedAt: new Date() })
          .where(and(
            eq(employmentHistory.employeeId, employeeProfileId),
            eq(employmentHistory.isCurrent, true),
          ));
      }
      await db
        .update(employmentHistory)
        .set({ ...data, updatedAt: new Date() })
        .where(and(
          eq(employmentHistory.id, id),
          eq(employmentHistory.employeeId, employeeProfileId),
        ));
      revalidatePath(`/hr/${profile.userId}`);
      return { ok: true, data: { id } };
    }

    if (data.isCurrent) {
      await db
        .update(employmentHistory)
        .set({ isCurrent: false, updatedAt: new Date() })
        .where(and(
          eq(employmentHistory.employeeId, employeeProfileId),
          eq(employmentHistory.isCurrent, true),
        ));
    }

    const [maxRow] = await db
      .select({ m: max(employmentHistory.orderIndex) })
      .from(employmentHistory)
      .where(eq(employmentHistory.employeeId, employeeProfileId));
    const orderIndex = (maxRow?.m ?? -1) + 1;

    const [inserted] = await db
      .insert(employmentHistory)
      .values({ ...data, employeeId: employeeProfileId, organizationId: profile.orgId, orderIndex })
      .returning({ id: employmentHistory.id });

    revalidatePath(`/hr/${profile.userId}`);
    return { ok: true, data: { id: inserted.id } };
  } catch {
    return { ok: false, error: "Алдаа гарлаа. Дахин оролдоно уу." };
  }
}

export async function deleteEmploymentHistory(
  id: string,
  employeeProfileId: string,
): Promise<ActionResult> {
  try {
    const { orgId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    await db
      .delete(employmentHistory)
      .where(and(
        eq(employmentHistory.id, id),
        eq(employmentHistory.employeeId, employeeProfileId),
      ));
    revalidatePath(`/hr/${profile.userId}`);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Алдаа гарлаа. Дахин оролдоно уу." };
  }
}

// ─────────────────────────────────────────────────────────────
// APPOINTMENTS
// ─────────────────────────────────────────────────────────────

export async function listAppointments(employeeProfileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(employeeProfileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  return db
    .select()
    .from(employeeAppointments)
    .where(eq(employeeAppointments.employeeId, employeeProfileId))
    .orderBy(employeeAppointments.appointedDate, employeeAppointments.orderIndex);
}

export async function upsertAppointment(
  employeeProfileId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { orgId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }

    const parsed = appointmentSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { id, ...data } = parsed.data;

    if (id) {
      if (data.isCurrent) {
        await db
          .update(employeeAppointments)
          .set({ isCurrent: false, updatedAt: new Date() })
          .where(and(
            eq(employeeAppointments.employeeId, employeeProfileId),
            eq(employeeAppointments.isCurrent, true),
          ));
      }
      await db
        .update(employeeAppointments)
        .set({ ...data, updatedAt: new Date() })
        .where(and(
          eq(employeeAppointments.id, id),
          eq(employeeAppointments.employeeId, employeeProfileId),
        ));
      revalidatePath(`/hr/${profile.userId}`);
      return { ok: true, data: { id } };
    }

    if (data.isCurrent) {
      await db
        .update(employeeAppointments)
        .set({ isCurrent: false, updatedAt: new Date() })
        .where(and(
          eq(employeeAppointments.employeeId, employeeProfileId),
          eq(employeeAppointments.isCurrent, true),
        ));
    }

    const [maxRow] = await db
      .select({ m: max(employeeAppointments.orderIndex) })
      .from(employeeAppointments)
      .where(eq(employeeAppointments.employeeId, employeeProfileId));
    const orderIndex = (maxRow?.m ?? -1) + 1;

    const [inserted] = await db
      .insert(employeeAppointments)
      .values({ ...data, employeeId: employeeProfileId, organizationId: profile.orgId, orderIndex })
      .returning({ id: employeeAppointments.id });

    revalidatePath(`/hr/${profile.userId}`);
    return { ok: true, data: { id: inserted.id } };
  } catch {
    return { ok: false, error: "Алдаа гарлаа. Дахин оролдоно уу." };
  }
}

export async function deleteAppointment(
  id: string,
  employeeProfileId: string,
): Promise<ActionResult> {
  try {
    const { orgId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    await db
      .delete(employeeAppointments)
      .where(and(
        eq(employeeAppointments.id, id),
        eq(employeeAppointments.employeeId, employeeProfileId),
      ));
    revalidatePath(`/hr/${profile.userId}`);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Алдаа гарлаа. Дахин оролдоно уу." };
  }
}
