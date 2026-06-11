"use server";

import { revalidatePath } from "next/cache";
import { eq, and, max } from "drizzle-orm";
import { db } from "@/db";
import {
  employeeFamily,
  employeeMilitary,
  employeeAwards,
  employeeLegalRecords,
  employeeWorks,
  employeeProfiles,
} from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import {
  familySchema,
  militarySchema,
  awardSchema,
  legalRecordSchema,
  workSchema,
} from "@/lib/validators/employee-extra";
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
  return { orgId, actorId: session.user.id };
}

async function getSensitiveReadScope() {
  const session = await requirePermission("hr:read-sensitive");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();
  return { orgId, actorId: session.user.id };
}

function isAuthorized(profileOrgId: string, sessionOrgId: string | null) {
  return sessionOrgId === null || profileOrgId === sessionOrgId;
}

async function nextOrder(
  table: typeof employeeFamily | typeof employeeAwards | typeof employeeLegalRecords | typeof employeeWorks,
  profileId: string,
): Promise<number> {
  const [row] = await db
    .select({ m: max((table as typeof employeeFamily).orderIndex) })
    .from(table as typeof employeeFamily)
    .where(eq((table as typeof employeeFamily).employeeId, profileId));
  return (row?.m ?? -1) + 1;
}

function revalidate(profileId: string) {
  revalidatePath(`/hr`);
}

// ─────────────────────────────────────────────────────────────
// FAMILY
// ─────────────────────────────────────────────────────────────

export async function listFamily(profileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];
  return db
    .select()
    .from(employeeFamily)
    .where(eq(employeeFamily.employeeId, profileId))
    .orderBy(employeeFamily.orderIndex, employeeFamily.createdAt);
}

export async function upsertFamily(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  const { orgId, actorId } = await getWriteScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }

  const parsed = familySchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { id, ...vals } = parsed.data;

  if (id) {
    await db
      .update(employeeFamily)
      .set({ ...vals, updatedAt: new Date() })
      .where(and(eq(employeeFamily.id, id), eq(employeeFamily.employeeId, profileId)));
  } else {
    const order = await nextOrder(employeeFamily, profileId);
    await db.insert(employeeFamily).values({
      ...vals,
      employeeId: profileId,
      organizationId: profile.orgId,
      orderIndex: order,
    });
  }

  revalidate(profileId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны гэр бүлийн мэдээллийг шинэчиллээ.`, link: `/hr/${profile.userId}` });
  return { ok: true, data: undefined };
}

export async function deleteFamily(
  profileId: string,
  id: string,
): Promise<ActionResult> {
  const { orgId, actorId } = await getWriteScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  await db
    .delete(employeeFamily)
    .where(and(eq(employeeFamily.id, id), eq(employeeFamily.employeeId, profileId)));
  revalidate(profileId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны гэр бүлийн мэдээллийг шинэчиллээ.`, link: `/hr/${profile.userId}` });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// MILITARY (1:1 upsert)
// ─────────────────────────────────────────────────────────────

export async function getMilitary(profileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return null;
  const [row] = await db
    .select()
    .from(employeeMilitary)
    .where(eq(employeeMilitary.employeeId, profileId))
    .limit(1);
  return row ?? null;
}

export async function upsertMilitary(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  const { orgId, actorId } = await getWriteScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }

  const parsed = militarySchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const [existing] = await db
    .select({ id: employeeMilitary.id })
    .from(employeeMilitary)
    .where(eq(employeeMilitary.employeeId, profileId))
    .limit(1);

  if (existing) {
    await db
      .update(employeeMilitary)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(employeeMilitary.id, existing.id));
  } else {
    await db.insert(employeeMilitary).values({
      ...parsed.data,
      employeeId: profileId,
      organizationId: profile.orgId,
    });
  }

  revalidate(profileId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны цэргийн мэдээллийг шинэчиллээ.`, link: `/hr/${profile.userId}` });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// AWARDS
// ─────────────────────────────────────────────────────────────

export async function listAwards(profileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];
  return db
    .select()
    .from(employeeAwards)
    .where(eq(employeeAwards.employeeId, profileId))
    .orderBy(employeeAwards.orderIndex, employeeAwards.createdAt);
}

export async function upsertAward(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  const { orgId, actorId } = await getWriteScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }

  const parsed = awardSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { id, ...vals } = parsed.data;

  if (id) {
    await db
      .update(employeeAwards)
      .set({ ...vals, updatedAt: new Date() })
      .where(and(eq(employeeAwards.id, id), eq(employeeAwards.employeeId, profileId)));
  } else {
    const order = await nextOrder(employeeAwards, profileId);
    await db.insert(employeeAwards).values({
      ...vals,
      employeeId: profileId,
      organizationId: profile.orgId,
      orderIndex: order,
    });
  }

  revalidate(profileId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны шагналын мэдээллийг шинэчиллээ.`, link: `/hr/${profile.userId}` });
  return { ok: true, data: undefined };
}

export async function deleteAward(
  profileId: string,
  id: string,
): Promise<ActionResult> {
  const { orgId, actorId } = await getWriteScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  await db
    .delete(employeeAwards)
    .where(and(eq(employeeAwards.id, id), eq(employeeAwards.employeeId, profileId)));
  revalidate(profileId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны шагналын мэдээллийг шинэчиллээ.`, link: `/hr/${profile.userId}` });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// LEGAL RECORDS (hr:read-sensitive for BOTH read AND write)
// ─────────────────────────────────────────────────────────────

export async function listLegalRecords(profileId: string) {
  const { orgId } = await getSensitiveReadScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];
  return db
    .select()
    .from(employeeLegalRecords)
    .where(eq(employeeLegalRecords.employeeId, profileId))
    .orderBy(employeeLegalRecords.orderIndex, employeeLegalRecords.createdAt);
}

export async function upsertLegalRecord(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  // hr:read-sensitive required for both read and write
  const { orgId, actorId } = await getSensitiveReadScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }

  const parsed = legalRecordSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { id, ...vals } = parsed.data;

  if (id) {
    await db
      .update(employeeLegalRecords)
      .set({ ...vals, updatedAt: new Date() })
      .where(and(eq(employeeLegalRecords.id, id), eq(employeeLegalRecords.employeeId, profileId)));
  } else {
    const order = await nextOrder(employeeLegalRecords, profileId);
    await db.insert(employeeLegalRecords).values({
      ...vals,
      employeeId: profileId,
      organizationId: profile.orgId,
      orderIndex: order,
    });
  }

  revalidate(profileId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны хууль эрх зүйн мэдээллийг шинэчиллээ.`, link: `/hr/${profile.userId}` });
  return { ok: true, data: undefined };
}

export async function deleteLegalRecord(
  profileId: string,
  id: string,
): Promise<ActionResult> {
  const { orgId, actorId } = await getSensitiveReadScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  await db
    .delete(employeeLegalRecords)
    .where(and(eq(employeeLegalRecords.id, id), eq(employeeLegalRecords.employeeId, profileId)));
  revalidate(profileId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны хууль эрх зүйн мэдээллийг шинэчиллээ.`, link: `/hr/${profile.userId}` });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// WORKS / PUBLICATIONS
// ─────────────────────────────────────────────────────────────

export async function listWorks(profileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];
  return db
    .select()
    .from(employeeWorks)
    .where(eq(employeeWorks.employeeId, profileId))
    .orderBy(employeeWorks.orderIndex, employeeWorks.createdAt);
}

export async function upsertWork(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  const { orgId, actorId } = await getWriteScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }

  const parsed = workSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { id, ...vals } = parsed.data;

  if (id) {
    await db
      .update(employeeWorks)
      .set({ ...vals, updatedAt: new Date() })
      .where(and(eq(employeeWorks.id, id), eq(employeeWorks.employeeId, profileId)));
  } else {
    const order = await nextOrder(employeeWorks, profileId);
    await db.insert(employeeWorks).values({
      ...vals,
      employeeId: profileId,
      organizationId: profile.orgId,
      orderIndex: order,
    });
  }

  revalidate(profileId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны бүтээлийн мэдээллийг шинэчиллээ.`, link: `/hr/${profile.userId}` });
  return { ok: true, data: undefined };
}

export async function deleteWork(
  profileId: string,
  id: string,
): Promise<ActionResult> {
  const { orgId, actorId } = await getWriteScope();
  const profile = await resolveProfile(profileId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  await db
    .delete(employeeWorks)
    .where(and(eq(employeeWorks.id, id), eq(employeeWorks.employeeId, profileId)));
  revalidate(profileId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны бүтээлийн мэдээллийг шинэчиллээ.`, link: `/hr/${profile.userId}` });
  return { ok: true, data: undefined };
}
