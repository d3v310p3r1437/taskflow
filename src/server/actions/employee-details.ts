"use server";

import { revalidatePath } from "next/cache";
import { eq, and, max } from "drizzle-orm";
import { withOrg, withOrgOrSystem } from "@/db/with-org";
import {
  employeeEducation,
  employeeTrainings,
  employeeCompetencies,
  employeeLanguages,
  employeeProfiles,
  users,
  COMPETENCY_KEYS,
} from "@/db/schema";
import type { CompetencyKey } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin, assertMayManageUser } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import {
  educationSchema,
  trainingSchema,
  competencySchema,
  languageSchema,
} from "@/lib/validators/employee-details";
import { zodFieldErrors, actionErrorMessage } from "./types";
import type { ActionResult } from "./types";

// ── Normalized competency row type ────────────────────────────
export type CompetencyEntry = {
  id: string | null;
  competencyKey: CompetencyKey;
  score: number | null;
  assessedDate: string | null;
  assessedByName: string | null;
};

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
  return { orgId, userId: session.user.id };
}

function isAuthorized(profileOrgId: string, sessionOrgId: string | null) {
  return sessionOrgId === null || profileOrgId === sessionOrgId;
}

// ─────────────────────────────────────────────────────────────
// EDUCATION
// ─────────────────────────────────────────────────────────────

export async function listEducation(employeeProfileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(employeeProfileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  return withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeEducation)
    .where(eq(employeeEducation.employeeId, employeeProfileId))
    .orderBy(employeeEducation.orderIndex, employeeEducation.createdAt));
}

export async function upsertEducation(
  employeeProfileId: string,
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { orgId, userId: actorId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const raw = Object.fromEntries(formData.entries());
    const parsed = educationSchema.safeParse({
      ...raw,
      hasScholarship: raw.hasScholarship === "true" || raw.hasScholarship === "on",
    });
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { id, ...data } = parsed.data;

    if (id) {
      // only an existing row of THIS profile — otherwise no notification (8b review)
      const [updated] = await withOrg(profile.orgId, (tx) => tx
        .update(employeeEducation)
        .set({ ...data, updatedAt: new Date() })
        .where(and(eq(employeeEducation.id, id), eq(employeeEducation.employeeId, employeeProfileId)))
        .returning({ id: employeeEducation.id }));
      if (!updated) return { ok: false, error: "Бичлэг олдсонгүй." };
      revalidatePath(`/hr/${profile.userId}`);
      if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: "Таны боловсролын мэдээлэл шинэчлэгдлээ", link: "/my-profile" });
      return { ok: true, data: { id } };
    }

    const [maxRow] = await withOrg(profile.orgId, (tx) => tx
      .select({ m: max(employeeEducation.orderIndex) })
      .from(employeeEducation)
      .where(eq(employeeEducation.employeeId, employeeProfileId)));
    const orderIndex = (maxRow?.m ?? -1) + 1;

    const [inserted] = await withOrg(profile.orgId, (tx) => tx
      .insert(employeeEducation)
      .values({ ...data, employeeId: employeeProfileId, organizationId: profile.orgId, orderIndex })
      .returning({ id: employeeEducation.id }));

    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: "Таны боловсролын мэдээлэл шинэчлэгдлээ", link: "/my-profile" });
    return { ok: true, data: { id: inserted.id } };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function deleteEducation(id: string, employeeProfileId: string): Promise<ActionResult> {
  try {
    const { orgId, userId: actorId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005
    await withOrg(profile.orgId, (tx) => tx
      .delete(employeeEducation)
      .where(and(eq(employeeEducation.id, id), eq(employeeEducation.employeeId, employeeProfileId))));
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: "Таны боловсролын мэдээлэл шинэчлэгдлээ", link: "/my-profile" });
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// TRAINING
// ─────────────────────────────────────────────────────────────

export async function listTrainings(employeeProfileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(employeeProfileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  return withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeTrainings)
    .where(eq(employeeTrainings.employeeId, employeeProfileId))
    .orderBy(employeeTrainings.orderIndex, employeeTrainings.createdAt));
}

export async function upsertTraining(
  employeeProfileId: string,
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { orgId, userId: actorId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const raw = Object.fromEntries(formData.entries());
    const parsed = trainingSchema.safeParse({
      ...raw,
      hasScholarship: raw.hasScholarship === "true" || raw.hasScholarship === "on",
    });
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { id, ...data } = parsed.data;

    if (id) {
      // only an existing row of THIS profile — otherwise no notification (8b review)
      const [updated] = await withOrg(profile.orgId, (tx) => tx
        .update(employeeTrainings)
        .set({ ...data, updatedAt: new Date() })
        .where(and(eq(employeeTrainings.id, id), eq(employeeTrainings.employeeId, employeeProfileId)))
        .returning({ id: employeeTrainings.id }));
      if (!updated) return { ok: false, error: "Бичлэг олдсонгүй." };
      revalidatePath(`/hr/${profile.userId}`);
      if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: "Таны сургалтын мэдээлэл шинэчлэгдлээ", link: "/my-profile" });
      return { ok: true, data: { id } };
    }

    const [maxRow] = await withOrg(profile.orgId, (tx) => tx
      .select({ m: max(employeeTrainings.orderIndex) })
      .from(employeeTrainings)
      .where(eq(employeeTrainings.employeeId, employeeProfileId)));
    const orderIndex = (maxRow?.m ?? -1) + 1;

    const [inserted] = await withOrg(profile.orgId, (tx) => tx
      .insert(employeeTrainings)
      .values({ ...data, employeeId: employeeProfileId, organizationId: profile.orgId, orderIndex })
      .returning({ id: employeeTrainings.id }));

    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: "Таны сургалтын мэдээлэл шинэчлэгдлээ", link: "/my-profile" });
    return { ok: true, data: { id: inserted.id } };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function deleteTraining(id: string, employeeProfileId: string): Promise<ActionResult> {
  try {
    const { orgId, userId: actorId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005
    await withOrg(profile.orgId, (tx) => tx
      .delete(employeeTrainings)
      .where(and(eq(employeeTrainings.id, id), eq(employeeTrainings.employeeId, employeeProfileId))));
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: "Таны сургалтын мэдээлэл шинэчлэгдлээ", link: "/my-profile" });
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// COMPETENCY (upsert — 11 fixed keys)
// ─────────────────────────────────────────────────────────────

export async function listCompetencies(employeeProfileId: string): Promise<CompetencyEntry[]> {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(employeeProfileId, orgId);

  const empty: CompetencyEntry[] = COMPETENCY_KEYS.map(key => ({
    id: null, competencyKey: key, score: null, assessedDate: null, assessedByName: null,
  }));

  if (!profile || !isAuthorized(profile.orgId, orgId)) return empty;

  const rows = await withOrg(profile.orgId, (tx) => tx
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
    .where(eq(employeeCompetencies.employeeId, employeeProfileId)));

  const byKey = Object.fromEntries(rows.map(r => [r.competencyKey, r]));

  return COMPETENCY_KEYS.map(key => {
    const row = byKey[key];
    const name = row?.assessedByLastName || row?.assessedByFirstName
      ? `${row.assessedByLastName ?? ""} ${row.assessedByFirstName ?? ""}`.trim()
      : null;
    return {
      id: row?.id ?? null,
      competencyKey: key,
      score: row?.score ?? null,
      assessedDate: row?.assessedDate ?? null,
      assessedByName: name,
    };
  });
}

export async function upsertCompetency(
  employeeProfileId: string,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const { orgId, userId } = await getWriteScope();
    const assessedBy = userId;
    const actorId = userId;
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const raw = Object.fromEntries(formData.entries());
    const parsed = competencySchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { competencyKey, score, assessedDate } = parsed.data;
    const orderIndex = COMPETENCY_KEYS.indexOf(competencyKey);

    await withOrg(profile.orgId, (tx) => tx
      .insert(employeeCompetencies)
      .values({
        employeeId: employeeProfileId,
        organizationId: profile.orgId,
        competencyKey,
        score,
        assessedDate: assessedDate ?? null,
        assessedBy,
        orderIndex,
      })
      .onConflictDoUpdate({
        target: [employeeCompetencies.employeeId, employeeCompetencies.competencyKey],
        set: { score, assessedDate: assessedDate ?? null, assessedBy, updatedAt: new Date() },
      }));

    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: "Таны чадварын мэдээлэл шинэчлэгдлээ", link: "/my-profile" });
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// LANGUAGE
// ─────────────────────────────────────────────────────────────

export async function listLanguages(employeeProfileId: string) {
  const { orgId } = await getReadScope();
  const profile = await resolveProfile(employeeProfileId, orgId);
  if (!profile || !isAuthorized(profile.orgId, orgId)) return [];

  return withOrg(profile.orgId, (tx) => tx
    .select()
    .from(employeeLanguages)
    .where(eq(employeeLanguages.employeeId, employeeProfileId))
    .orderBy(employeeLanguages.orderIndex, employeeLanguages.createdAt));
}

export async function upsertLanguage(
  employeeProfileId: string,
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { orgId, userId: actorId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005

    const raw = Object.fromEntries(formData.entries());
    const parsed = languageSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { id, ...data } = parsed.data;

    if (id) {
      // only an existing row of THIS profile — otherwise no notification (8b review)
      const [updated] = await withOrg(profile.orgId, (tx) => tx
        .update(employeeLanguages)
        .set({ ...data, updatedAt: new Date() })
        .where(and(eq(employeeLanguages.id, id), eq(employeeLanguages.employeeId, employeeProfileId)))
        .returning({ id: employeeLanguages.id }));
      if (!updated) return { ok: false, error: "Бичлэг олдсонгүй." };
      revalidatePath(`/hr/${profile.userId}`);
      if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: "Таны хэлний мэдээлэл шинэчлэгдлээ", link: "/my-profile" });
      return { ok: true, data: { id } };
    }

    const [maxRow] = await withOrg(profile.orgId, (tx) => tx
      .select({ m: max(employeeLanguages.orderIndex) })
      .from(employeeLanguages)
      .where(eq(employeeLanguages.employeeId, employeeProfileId)));
    const orderIndex = (maxRow?.m ?? -1) + 1;

    const [inserted] = await withOrg(profile.orgId, (tx) => tx
      .insert(employeeLanguages)
      .values({ ...data, employeeId: employeeProfileId, organizationId: profile.orgId, orderIndex })
      .returning({ id: employeeLanguages.id }));

    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: "Таны хэлний мэдээлэл шинэчлэгдлээ", link: "/my-profile" });
    return { ok: true, data: { id: inserted.id } };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function deleteLanguage(id: string, employeeProfileId: string): Promise<ActionResult> {
  try {
    const { orgId, userId: actorId } = await getWriteScope();
    const profile = await resolveProfile(employeeProfileId, orgId);
    if (!profile || !isAuthorized(profile.orgId, orgId)) {
      return { ok: false, error: "Хандах эрхгүй" };
    }
    if (profile.userId) await assertMayManageUser(actorId, profile.userId); // SEC-005
    await withOrg(profile.orgId, (tx) => tx
      .delete(employeeLanguages)
      .where(and(eq(employeeLanguages.id, id), eq(employeeLanguages.employeeId, employeeProfileId))));
    revalidatePath(`/hr/${profile.userId}`);
    if (profile.userId) void notify({ organizationId: profile.orgId, userId: profile.userId, actorId, type: "hr_profile_updated", title: "Мэдээлэл шинэчлэгдлээ", body: "Таны хэлний мэдээлэл шинэчлэгдлээ", link: "/my-profile" });
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: actionErrorMessage(err) };
  }
}
