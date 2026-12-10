"use server";

import { headcountWhere } from "@/server/queries/headcount";
import { revalidatePath } from "next/cache";
import { activeLeaveColumns } from "@/lib/hr/active-leave-sql";
import { eq, and, max, sql, inArray, desc } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, withOrgOrSystem } from "@/db/with-org";
import {
  employeeFamily,
  employeeMilitary,
  employeeAwards,
  employeeLegalRecords,
  employeeWorks,
  employeeChildren,
  employeeDisabilityRecords,
  employeeProfiles,
  userOrgUnits,
  orgUnits,
  positions,
  users,
} from "@/db/schema";
import {
  requireAnyPermission, requirePermission, getSessionOrgId, isSuperAdmin, getUnitScopeIds, assertMayManageUser,
} from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { notify } from "@/lib/notify";
import {
  familySchema,
  militarySchema,
  awardSchema,
  legalRecordSchema,
  workSchema,
  childrenSchema,
  disabilityRecordSchema,
} from "@/lib/validators/employee-extra";
import { parseRegisterNo, toDateInputValue } from "@/lib/utils/parse-register";
import { orgPeopleOrderBy } from "@/lib/utils/employee-order";
import { PRIMARY_SUBTYPES_SQL_LIST } from "@/lib/hr/appointment-subtype";
import { collectDescendantUnitIds } from "@/server/queries/org-units";
import { isUserInUnitScope } from "@/server/queries/unit-scope";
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

/** Children reads (D-28): children:read (whole org) or children:read:unit (own unit scope only). */
async function getReadScope() {
  const { session, grantedKeys } = await requireAnyPermission(["children:read", "children:read:unit"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();
  const isScoped = !superAdmin && !grantedKeys.includes("children:read") && grantedKeys.includes("children:read:unit");
  return { orgId, isScoped, userId: session.user.id };
}

/** HR-002: family / military / awards / works need full hr:read — children:read:unit doesn't reach them. */
async function getHrReadScope() {
  const session = await requirePermission("hr:read");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();
  return { orgId };
}

/** SEC-005: a super-admin's HR record may only be changed by a super-admin. Error result or null. */
async function denyIfProtected(actorId: string, targetUserId: string | null): Promise<{ ok: false; error: string } | null> {
  if (!targetUserId) return null;
  try {
    await assertMayManageUser(actorId, targetUserId);
    return null;
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

async function getWriteScope() {
  const session = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();
  return { orgId, actorId: session.user.id, actorName: session.user.name ?? null };
}

async function getSensitiveReadScope() {
  const session = await requirePermission("hr:read-sensitive");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();
  return { orgId, actorId: session.user.id, actorName: session.user.name ?? null };
}

function isAuthorized(profileOrgId: string, sessionOrgId: string | null) {
  return sessionOrgId === null || profileOrgId === sessionOrgId;
}

async function nextOrder(
  table: typeof employeeFamily | typeof employeeAwards | typeof employeeLegalRecords | typeof employeeWorks,
  profileId: string,
  orgId: string,
): Promise<number> {
  const [row] = await withOrg(orgId, (tx) => tx
    .select({ m: max((table as typeof employeeFamily).orderIndex) })
    .from(table as typeof employeeFamily)
    .where(eq((table as typeof employeeFamily).employeeId, profileId)));
  return (row?.m ?? -1) + 1;
}

function revalidate(profileId: string, userId?: string | null) {
  revalidatePath(`/hr`);
  revalidatePath("/hr");
  if (userId) revalidatePath(`/hr/${userId}`);
}

// ─────────────────────────────────────────────────────────────
// FAMILY
// ─────────────────────────────────────────────────────────────

export async function listFamily(profileId: string) {
  const { orgId } = await getHrReadScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];
  return withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeFamily)
    .where(eq(employeeFamily.employeeId, profileId))
    .orderBy(employeeFamily.orderIndex, employeeFamily.createdAt));
}

export async function upsertFamily(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  const { orgId, actorId, actorName } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;

  const parsed = familySchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { id, ...vals } = parsed.data;

  if (id) {
    // only an existing row of THIS profile — otherwise no audit / notification (8a review)
    const [updated] = await withOrg(profile.orgId, (tx) => tx
      .update(employeeFamily)
      .set({ ...vals, updatedAt: new Date() })
      .where(and(eq(employeeFamily.id, id), eq(employeeFamily.employeeId, profileId)))
      .returning({ id: employeeFamily.id }));
    if (!updated) return { ok: false, error: "Бичлэг олдсонгүй." };
  } else {
    const order = await nextOrder(employeeFamily, profileId, profile.orgId);
    await withOrg(profile.orgId, (tx) => tx.insert(employeeFamily).values({
      ...vals,
      employeeId: profileId,
      organizationId: profile.orgId,
      orderIndex: order,
    }));
  }

  // HR-015 (8.7): profile detail edits are audited like the other tabs.
  void writeAuditLog({
    organizationId: profile.orgId,
    actorUserId: actorId,
    actorName,
    action: id ? "family_member.updated" : "family_member.created",
    targetType: "employee_family",
    targetId: id ?? profileId,
    summary: id ? "Гэр бүлийн гишүүн шинэчлэгдлээ" : "Гэр бүлийн гишүүн нэмэгдлээ",
    metadata: { profileId },
  });
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны гэр бүлийн мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

export async function deleteFamily(
  profileId: string,
  id: string,
): Promise<ActionResult> {
  const { orgId, actorId } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;
  await withOrg(profile.orgId, (tx) => tx
    .delete(employeeFamily)
    .where(and(eq(employeeFamily.id, id), eq(employeeFamily.employeeId, profileId))));
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны гэр бүлийн мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// MILITARY (1:1 upsert)
// ─────────────────────────────────────────────────────────────

export async function getMilitary(profileId: string) {
  const { orgId } = await getHrReadScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return null;
  const [row] = await withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeMilitary)
    .where(eq(employeeMilitary.employeeId, profileId))
    .limit(1));
  return row ?? null;
}

export async function upsertMilitary(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  const { orgId, actorId, actorName } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;

  const parsed = militarySchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const [existing] = await withOrg(profile.orgId, (tx) => tx
    .select({ id: employeeMilitary.id })
    .from(employeeMilitary)
    .where(eq(employeeMilitary.employeeId, profileId))
    .limit(1));

  if (existing) {
    await withOrg(profile.orgId, (tx) => tx
      .update(employeeMilitary)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(employeeMilitary.id, existing.id)));
  } else {
    await withOrg(profile.orgId, (tx) => tx.insert(employeeMilitary).values({
      ...parsed.data,
      employeeId: profileId,
      organizationId: profile.orgId,
    }));
  }

  // HR-015 (8.7): profile detail edits are audited like the other tabs.
  void writeAuditLog({
    organizationId: profile.orgId,
    actorUserId: actorId,
    actorName,
    action: existing ? "military_record.updated" : "military_record.created",
    targetType: "employee_military",
    targetId: existing?.id ?? profileId,
    summary: existing ? "Цэргийн алба шинэчлэгдлээ" : "Цэргийн алба нэмэгдлээ",
    metadata: { profileId },
  });
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны цэргийн мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// AWARDS
// ─────────────────────────────────────────────────────────────

export async function listAwards(profileId: string) {
  const { orgId } = await getHrReadScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];
  return withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeAwards)
    .where(eq(employeeAwards.employeeId, profileId))
    .orderBy(employeeAwards.orderIndex, employeeAwards.createdAt));
}

export async function upsertAward(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  const { orgId, actorId, actorName } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;

  const parsed = awardSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { id, ...vals } = parsed.data;

  if (id) {
    // only an existing row of THIS profile — otherwise no audit / notification (8a review)
    const [updated] = await withOrg(profile.orgId, (tx) => tx
      .update(employeeAwards)
      .set({ ...vals, updatedAt: new Date() })
      .where(and(eq(employeeAwards.id, id), eq(employeeAwards.employeeId, profileId)))
      .returning({ id: employeeAwards.id }));
    if (!updated) return { ok: false, error: "Бичлэг олдсонгүй." };
  } else {
    const order = await nextOrder(employeeAwards, profileId, profile.orgId);
    await withOrg(profile.orgId, (tx) => tx.insert(employeeAwards).values({
      ...vals,
      employeeId: profileId,
      organizationId: profile.orgId,
      orderIndex: order,
    }));
  }

  // HR-015 (8.7): profile detail edits are audited like the other tabs.
  void writeAuditLog({
    organizationId: profile.orgId,
    actorUserId: actorId,
    actorName,
    action: id ? "award.updated" : "award.created",
    targetType: "employee_award",
    targetId: id ?? profileId,
    summary: id ? "Шагнал шинэчлэгдлээ" : "Шагнал нэмэгдлээ",
    metadata: { profileId },
  });
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны шагналын мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

export async function deleteAward(
  profileId: string,
  id: string,
): Promise<ActionResult> {
  const { orgId, actorId } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;
  await withOrg(profile.orgId, (tx) => tx
    .delete(employeeAwards)
    .where(and(eq(employeeAwards.id, id), eq(employeeAwards.employeeId, profileId))));
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны шагналын мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// DISABILITY RECORDS (Хөдөлмөрийн чадвар алдалт — hr:read / hr:write)
// Идэвхтэй бичлэг → ээлжийн амралтын суурь 15→20 (Хөдөлмөрийн тухай хууль 99.2).
// Эмнэлгийн/хууль зүйн мэдээлэл тул зөвхөн ХН засварлана (self-service байхгүй).
// ─────────────────────────────────────────────────────────────

export async function listDisabilityRecords(profileId: string) {
  // Эмнэлгийн онош (diseaseName/diseaseCode) агуулдаг тул уншихыг бичихтэй адил
  // hr:write-аар хаана (children:read:unit гэх сул эрхээр хандахаас сэргийлнэ).
  const { orgId } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];
  return withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeDisabilityRecords)
    .where(eq(employeeDisabilityRecords.employeeId, profileId))
    .orderBy(desc(employeeDisabilityRecords.startDate), desc(employeeDisabilityRecords.createdAt)));
}

export async function upsertDisabilityRecord(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  const { orgId, actorId, actorName } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;

  const parsed = disabilityRecordSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { id, ...vals } = parsed.data;
  const values = {
    startDate:      vals.startDate,
    endDate:        vals.endDate ?? null,
    percentage:     vals.percentage ?? null,
    documentNumber: vals.documentNumber ?? null,
    diseaseName:    vals.diseaseName ?? null,
    diseaseCode:    vals.diseaseCode ?? null,
  };

  if (id) {
    // only an existing row of THIS profile — otherwise no audit / notification (8a review)
    const [updated] = await withOrg(profile.orgId, (tx) => tx
      .update(employeeDisabilityRecords)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(employeeDisabilityRecords.id, id), eq(employeeDisabilityRecords.employeeId, profileId)))
      .returning({ id: employeeDisabilityRecords.id }));
    if (!updated) return { ok: false, error: "Бичлэг олдсонгүй." };
  } else {
    await withOrg(profile.orgId, (tx) => tx.insert(employeeDisabilityRecords).values({
      ...values,
      employeeId:     profileId,
      organizationId: profile.orgId,
      createdBy:      actorId,
    }));
  }

  void writeAuditLog({
    organizationId: profile.orgId,
    actorUserId: actorId,
    actorName,
    action: id ? "disability_record.updated" : "disability_record.created",
    targetType: "employee_disability_record",
    targetId: id ?? profileId,
    summary: id ? "Хөдөлмөрийн чадвар алдалтын бүртгэл шинэчлэгдлээ" : "Хөдөлмөрийн чадвар алдалтын бүртгэл нэмэгдлээ",
    metadata: { profileId },
  });
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны хөдөлмөрийн чадвар алдалтын мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

export async function deleteDisabilityRecord(
  profileId: string,
  id: string,
): Promise<ActionResult> {
  const { orgId, actorId, actorName } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;
  await withOrg(profile.orgId, (tx) => tx
    .delete(employeeDisabilityRecords)
    .where(and(eq(employeeDisabilityRecords.id, id), eq(employeeDisabilityRecords.employeeId, profileId))));
  void writeAuditLog({
    organizationId: profile.orgId,
    actorUserId: actorId,
    actorName,
    action: "disability_record.deleted",
    targetType: "employee_disability_record",
    targetId: id,
    summary: "Хөдөлмөрийн чадвар алдалтын бүртгэл устгагдлаа",
    metadata: { profileId },
  });
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны хөдөлмөрийн чадвар алдалтын мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// LEGAL RECORDS (hr:read-sensitive for BOTH read AND write)
// ─────────────────────────────────────────────────────────────

export async function listLegalRecords(profileId: string) {
  const { orgId } = await getSensitiveReadScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];
  return withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeLegalRecords)
    .where(eq(employeeLegalRecords.employeeId, profileId))
    .orderBy(employeeLegalRecords.orderIndex, employeeLegalRecords.createdAt));
}

export async function upsertLegalRecord(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  // hr:read-sensitive required for both read and write
  const { orgId, actorId, actorName } = await getSensitiveReadScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;

  const parsed = legalRecordSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { id, ...vals } = parsed.data;

  if (id) {
    // only an existing row of THIS profile — otherwise no audit / notification (8a review)
    const [updated] = await withOrg(profile.orgId, (tx) => tx
      .update(employeeLegalRecords)
      .set({ ...vals, updatedAt: new Date() })
      .where(and(eq(employeeLegalRecords.id, id), eq(employeeLegalRecords.employeeId, profileId)))
      .returning({ id: employeeLegalRecords.id }));
    if (!updated) return { ok: false, error: "Бичлэг олдсонгүй." };
  } else {
    const order = await nextOrder(employeeLegalRecords, profileId, profile.orgId);
    await withOrg(profile.orgId, (tx) => tx.insert(employeeLegalRecords).values({
      ...vals,
      employeeId: profileId,
      organizationId: profile.orgId,
      orderIndex: order,
    }));
  }

  // HR-015 (8.7): profile detail edits are audited like the other tabs.
  void writeAuditLog({
    organizationId: profile.orgId,
    actorUserId: actorId,
    actorName,
    action: id ? "legal_record.updated" : "legal_record.created",
    targetType: "employee_legal_record",
    targetId: id ?? profileId,
    summary: id ? "Эрх зүйн бүртгэл шинэчлэгдлээ" : "Эрх зүйн бүртгэл нэмэгдлээ",
    metadata: { profileId },
  });
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны хууль эрх зүйн мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

export async function deleteLegalRecord(
  profileId: string,
  id: string,
): Promise<ActionResult> {
  const { orgId, actorId } = await getSensitiveReadScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;
  await withOrg(profile.orgId, (tx) => tx
    .delete(employeeLegalRecords)
    .where(and(eq(employeeLegalRecords.id, id), eq(employeeLegalRecords.employeeId, profileId))));
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны хууль эрх зүйн мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// WORKS / PUBLICATIONS
// ─────────────────────────────────────────────────────────────

export async function listWorks(profileId: string) {
  const { orgId } = await getHrReadScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];
  return withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeWorks)
    .where(eq(employeeWorks.employeeId, profileId))
    .orderBy(employeeWorks.orderIndex, employeeWorks.createdAt));
}

export async function upsertWork(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  const { orgId, actorId, actorName } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;

  const parsed = workSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { id, ...vals } = parsed.data;

  if (id) {
    // only an existing row of THIS profile — otherwise no audit / notification (8a review)
    const [updated] = await withOrg(profile.orgId, (tx) => tx
      .update(employeeWorks)
      .set({ ...vals, updatedAt: new Date() })
      .where(and(eq(employeeWorks.id, id), eq(employeeWorks.employeeId, profileId)))
      .returning({ id: employeeWorks.id }));
    if (!updated) return { ok: false, error: "Бичлэг олдсонгүй." };
  } else {
    const order = await nextOrder(employeeWorks, profileId, profile.orgId);
    await withOrg(profile.orgId, (tx) => tx.insert(employeeWorks).values({
      ...vals,
      employeeId: profileId,
      organizationId: profile.orgId,
      orderIndex: order,
    }));
  }

  // HR-015 (8.7): profile detail edits are audited like the other tabs.
  void writeAuditLog({
    organizationId: profile.orgId,
    actorUserId: actorId,
    actorName,
    action: id ? "work.updated" : "work.created",
    targetType: "employee_work",
    targetId: id ?? profileId,
    summary: id ? "Бүтээл шинэчлэгдлээ" : "Бүтээл нэмэгдлээ",
    metadata: { profileId },
  });
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны бүтээлийн мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

export async function deleteWork(
  profileId: string,
  id: string,
): Promise<ActionResult> {
  const { orgId, actorId } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;
  await withOrg(profile.orgId, (tx) => tx
    .delete(employeeWorks)
    .where(and(eq(employeeWorks.id, id), eq(employeeWorks.employeeId, profileId))));
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны бүтээлийн мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// CHILDREN
// ─────────────────────────────────────────────────────────────

export async function listChildren(profileId: string) {
  const { orgId, isScoped, userId } = await getReadScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];
  // HR-002: children:read:unit only reaches employees inside the caller's unit scope
  if (isScoped && !(await isUserInUnitScope(userId, profile.orgId, profile.userId))) return [];
  return withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeChildren)
    .where(eq(employeeChildren.employeeId, profileId))
    .orderBy(employeeChildren.birthDate, employeeChildren.createdAt));
}

export async function upsertChild(
  profileId: string,
  data: unknown,
): Promise<ActionResult> {
  const { orgId, actorId, actorName } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;

  const parsed = childrenSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Оролт буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { id, registrationNo, isForeign, foreignDocumentNumber, ...rest } = parsed.data;

  // Эцсийн эх сурвалж: Монгол бол register-ээс parse; Гадаад бол формын огноо/хүйс.
  let birthDate = rest.birthDate;
  let gender    = rest.gender;
  if (!isForeign && registrationNo) {
    const reg = parseRegisterNo(registrationNo);
    if (reg) {
      birthDate = toDateInputValue(reg.birthDate);
      gender    = reg.gender;
    }
  }

  const vals = {
    ...rest,
    registrationNo:        isForeign ? null : (registrationNo ?? null),
    isForeign,
    foreignDocumentNumber: isForeign ? (foreignDocumentNumber ?? null) : null,
    birthDate,
    gender,
  };

  if (id) {
    // only an existing row of THIS profile — otherwise no audit / notification (8a review)
    const [updated] = await withOrg(profile.orgId, (tx) => tx
      .update(employeeChildren)
      .set({ ...vals, updatedAt: new Date() })
      .where(and(eq(employeeChildren.id, id), eq(employeeChildren.employeeId, profileId)))
      .returning({ id: employeeChildren.id }));
    if (!updated) return { ok: false, error: "Бичлэг олдсонгүй." };
  } else {
    await withOrg(profile.orgId, (tx) => tx.insert(employeeChildren).values({
      ...vals,
      employeeId:     profileId,
      organizationId: profile.orgId,
    }));
  }

  void writeAuditLog({
    organizationId: profile.orgId,
    actorUserId: actorId,
    actorName,
    action: id ? "child.updated" : "child.created",
    targetType: "employee_child",
    targetId: id ?? profileId,
    summary: id ? "Ажилтны хүүхдийн мэдээлэл шинэчлэгдлээ" : "Ажилтны хүүхдийн мэдээлэл нэмэгдлээ",
    metadata: { profileId },
  });
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны хүүхдийн мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

export async function deleteChild(
  profileId: string,
  id: string,
): Promise<ActionResult> {
  const { orgId, actorId, actorName } = await getWriteScope();
  const profile = await resolveProfile(profileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) {
    return { ok: false, error: "Хандах эрхгүй" };
  }
  const denied = await denyIfProtected(actorId, profile.userId); // SEC-005
  if (denied) return denied;
  await withOrg(profile.orgId, (tx) => tx
    .delete(employeeChildren)
    .where(and(eq(employeeChildren.id, id), eq(employeeChildren.employeeId, profileId))));
  void writeAuditLog({
    organizationId: profile.orgId,
    actorUserId: actorId,
    actorName,
    action: "child.deleted",
    targetType: "employee_child",
    targetId: id,
    summary: "Ажилтны хүүхдийн мэдээлэл устгагдлаа",
    metadata: { profileId },
  });
  revalidate(profileId, profile.userId);
  if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: (actor: string) => `[${actor}] таны хүүхдийн мэдээллийг шинэчиллээ.`, link: "/my-profile" });
  return { ok: true, data: undefined };
}

// ─────────────────────────────────────────────────────────────
// CHILDREN DASHBOARD (org-wide)
// ─────────────────────────────────────────────────────────────

export type OrgChildRow = {
  childId:        string;
  lastName:       string;
  firstName:      string;
  registrationNo: string | null;
  birthDate:      string | null;
  gender:         string | null;
  employeeId:     string;
  employeeUserId: string | null;
  employeeName:   string;
  unitId:         string | null;
  unitName:       string | null;
  positionName:   string | null;
  /** HR-008: parent's current long leave */
  activeLeaveType: string | null;
  activeLeaveEnd:  string | null;
  ageYears:       number | null;
  isUnder16:      boolean;
};

export async function getOrgChildrenData(orgUnitId?: string): Promise<OrgChildRow[]> {
  const { orgId, isScoped, userId } = await getReadScope();
  if (!orgId) return [];

  // Compute scope unit IDs for children:read:unit permission
  let scopeUnitIds: string[] | null = null;
  if (isScoped) {
    scopeUnitIds = await getUnitScopeIds(userId, orgId);
  }

  // Effective unit IDs: intersect client-provided filter with scope (bypass guard)
  let effectiveUnitIds: string[] | null = null;
  if (orgUnitId) {
    // Resolve orgUnitId and its descendants
    const descs = await collectDescendantUnitIds(orgId, [orgUnitId]);
    effectiveUnitIds = scopeUnitIds
      ? descs.filter((id) => scopeUnitIds!.includes(id))
      : descs;
  } else if (scopeUnitIds) {
    effectiveUnitIds = scopeUnitIds;
  }

  // Unit is resolved via the employee's PRIMARY assignment (user_org_units.is_primary),
  // the same canonical source used across the system (getUsers, getEmployees, HR dashboard).
  // This is deterministic and reflects the current/primary post — NOT a nondeterministic
  // secondary (хавсран/түр орлон) appointment.
  // Q-13: only current employees' children — terminated (archive) / deactivated parents drop out;
  // on_leave (e.g. child-care leave) stays.
  const whereConditions = [eq(employeeChildren.organizationId, orgId), headcountWhere("total")!];
  if (effectiveUnitIds) {
    if (effectiveUnitIds.length === 0) return [];
    whereConditions.push(
      inArray(
        employeeProfiles.userId,
        db.select({ id: userOrgUnits.userId })
          .from(userOrgUnits)
          .where(and(
            inArray(userOrgUnits.orgUnitId, effectiveUnitIds),
            eq(userOrgUnits.isPrimary, true),
          ))
      )
    );
  }

  const rows = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      childId:        employeeChildren.id,
      lastName:       employeeChildren.lastName,
      firstName:      employeeChildren.firstName,
      registrationNo: employeeChildren.registrationNo,
      birthDate:      employeeChildren.birthDate,
      gender:         employeeChildren.gender,
      employeeId:     employeeProfiles.id,
      employeeUserId: employeeProfiles.userId,
      empLastName:    users.lastName,
      empFirstName:   users.firstName,
      unitId:         userOrgUnits.orgUnitId,
      unitName:       orgUnits.name,
      // Canonical current-position resolution (employees.ts-тэй ижил):
      // үндсэн эх сурвалж user_org_units.position_id, дутвал is_current томилгоо.
      positionName: sql<string | null>`COALESCE(${positions.name}, (
        SELECT p.name FROM employee_appointments ea
        JOIN positions p ON p.id = ea.position_id
        WHERE ea.employee_id = ${employeeProfiles.id}
          AND ea.is_current = true
          AND (ea.appointment_subtype IS NULL OR ea.appointment_subtype IN (${sql.raw(PRIMARY_SUBTYPES_SQL_LIST)}))
        LIMIT 1
      ))`,
      ...activeLeaveColumns(employeeProfiles.id, employeeProfiles.organizationId),
      // Эрэмбэлэх түлхүүрүүд: нэгжийн order_index → албан тушаалын sort_order.
      unitOrder:     orgUnits.orderIndex,
      positionSort:  positions.sortOrder,
      ageYears: sql<number | null>`
        CASE WHEN ${employeeChildren.birthDate} IS NOT NULL
          THEN EXTRACT(YEAR FROM AGE(CURRENT_DATE, ${employeeChildren.birthDate}::date))::int
          ELSE NULL
        END
      `,
    })
    .from(employeeChildren)
    .innerJoin(employeeProfiles, eq(employeeChildren.employeeId, employeeProfiles.id))
    .innerJoin(users,            eq(employeeProfiles.userId, users.id))
    .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, employeeProfiles.userId), eq(userOrgUnits.isPrimary, true)))
    .leftJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
    .leftJoin(positions, eq(userOrgUnits.positionId, positions.id))
    .where(and(...whereConditions))
    .orderBy(...orgPeopleOrderBy(), employeeChildren.birthDate));

  return rows.map(r => ({
    childId:        r.childId,
    lastName:       r.lastName,
    firstName:      r.firstName,
    registrationNo: r.registrationNo,
    birthDate:      r.birthDate,
    gender:         r.gender,
    employeeId:     r.employeeId,
    employeeUserId: r.employeeUserId,
    employeeName:   `${r.empLastName ?? ""} ${r.empFirstName ?? ""}`.trim(),
    unitId:         r.unitId,
    unitName:       r.unitName,
    positionName:   r.positionName,
    activeLeaveType: r.activeLeaveType,
    activeLeaveEnd:  r.activeLeaveEnd,
    ageYears:       r.ageYears,
    // Null birth_date → isUnder16=false (unknown age goes to 16+ group)
    isUnder16:      r.ageYears !== null && r.ageYears < 16,
  }));
}
