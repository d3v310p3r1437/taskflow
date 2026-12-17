"use server";

import { revalidatePath } from "next/cache";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, withOrgOrSystem } from "@/db/with-org";
import {
  leaveOverlapRules,
  leaveConflictPairs,
  employeeProfiles,
  employeeAppointments,
  orgUnits,
  users,
  organizations,
} from "@/db/schema";
import { AuthError, requireSession, requireAnyPermission, requirePermission, getSessionOrgId, isSuperAdmin, getUnitScopeIds } from "@/lib/rbac";
import { setMaxConcurrentSchema, addConflictPairSchema } from "@/lib/validators/leave-rules";
import { checkConflictsCore, primaryUnitOf } from "@/server/queries/leave-conflicts";
import { z } from "zod";
import { m } from "@/lib/validators/messages";
import { writeAuditLog } from "@/lib/audit";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────────

import type { ConflictResult } from "@/server/queries/leave-conflicts";
import { requireModule } from "@/lib/modules/state";
export type { ConflictResult };

export type OverlapRulesData = {
  maxConcurrent: number | null;
  conflictPairs: Array<{
    id:    string;
    name1: string;
    name2: string;
    note:  string | null;
  }>;
};

export type UnitEmployeeOption = { profileId: string; name: string };

// ── Internal scope helper ────────────────────────────────────────

/** Checks leave:manage OR leave:manage:unit, returns scope info. */
async function resolveRulesScope() {
  const { session, grantedKeys } = await requireAnyPermission(["leave:manage", "leave:manage:unit"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();
  const isScoped = !superAdmin && !grantedKeys.includes("leave:manage") && grantedKeys.includes("leave:manage:unit");
  return { session, superAdmin, orgId, isScoped };
}

/** Returns scope unit IDs if scoped; throws FORBIDDEN if orgUnitId is out of scope. */
async function assertUnitInScope(
  orgUnitId: string,
  userId: string,
  userOrgId: string,
  isScoped: boolean
): Promise<void> {
  if (!isScoped) return;
  const scopeIds = await getUnitScopeIds(userId, userOrgId);
  if (!scopeIds.includes(orgUnitId)) {
    throw new AuthError("FORBIDDEN", "Энэ нэгжид хандах эрх байхгүй.");
  }
}

// ── Public: check for the logged-in employee (request flow) ──────

export async function checkLeaveConflictsAsEmployee(params: {
  startDate: string;
  endDate:   string;
}): Promise<ConflictResult | null> {
  await requireModule("leave");
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const [profile] = await withOrg(orgId, (tx) => tx
    .select({ id: employeeProfiles.id, organizationId: employeeProfiles.organizationId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.userId, session.user.id))
    .limit(1));

  if (!profile) return null;

  const unitId = await primaryUnitOf(profile.id, profile.organizationId);
  if (!unitId) return null;

  return checkConflictsCore(profile.organizationId, unitId, params.startDate, params.endDate, profile.id);
}

// ── Public: check for a specific profile (HR grant/approve flow) ─

export async function checkLeaveConflictsForProfile(params: {
  profileId:  string;
  orgUnitId?: string | null;
  startDate:  string;
  endDate:    string;
}): Promise<ConflictResult | null> {
  await requireModule("leave");
  const session    = await requirePermission("hr:read");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const [profile] = await withOrgOrSystem(orgId, (tx) => tx
    .select({ organizationId: employeeProfiles.organizationId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, params.profileId))
    .limit(1));

  if (!profile) return null;
  if (orgId && profile.organizationId !== orgId) return null;

  let orgUnitId = params.orgUnitId ?? null;

  if (!orgUnitId) orgUnitId = await primaryUnitOf(params.profileId, profile.organizationId);

  if (!orgUnitId) return null;

  return checkConflictsCore(profile.organizationId, orgUnitId, params.startDate, params.endDate, params.profileId);
}

// ── Read: rules for a unit ────────────────────────────────────────

export async function getOverlapRules(orgUnitId: string): Promise<OverlapRulesData> {
  const { session, orgId, isScoped } = await resolveRulesScope();
  if (isScoped && orgId) await assertUnitInScope(orgUnitId, session.user.id, orgId, isScoped);

  const [rule] = await db
    .select({ maxConcurrent: leaveOverlapRules.maxConcurrent })
    .from(leaveOverlapRules)
    .where(and(
      eq(leaveOverlapRules.orgUnitId, orgUnitId),
      orgId ? eq(leaveOverlapRules.organizationId, orgId) : undefined,
    ))
    .limit(1);

  const pairRows = await db
    .select({
      id:         leaveConflictPairs.id,
      profileId1: leaveConflictPairs.profileId1,
      profileId2: leaveConflictPairs.profileId2,
      note:       leaveConflictPairs.note,
    })
    .from(leaveConflictPairs)
    .where(and(
      eq(leaveConflictPairs.orgUnitId, orgUnitId),
      orgId ? eq(leaveConflictPairs.organizationId, orgId) : undefined,
    ))
    .orderBy(leaveConflictPairs.createdAt);

  if (pairRows.length === 0) {
    return { maxConcurrent: rule?.maxConcurrent ?? null, conflictPairs: [] };
  }

  const profileIds = [...new Set([
    ...pairRows.map((p) => p.profileId1),
    ...pairRows.map((p) => p.profileId2),
  ])];

  const nameRows = await withOrgOrSystem(orgId, (tx) => tx
    .select({ id: employeeProfiles.id, lastName: users.lastName, firstName: users.firstName })
    .from(employeeProfiles)
    .innerJoin(users, eq(employeeProfiles.userId, users.id))
    .where(inArray(employeeProfiles.id, profileIds)));

  const nameMap = new Map(nameRows.map((r) => [
    r.id,
    `${r.lastName?.charAt(0) ?? ""}. ${r.firstName ?? ""}`,
  ]));

  return {
    maxConcurrent: rule?.maxConcurrent ?? null,
    conflictPairs: pairRows.map((p) => ({
      id:    p.id,
      name1: nameMap.get(p.profileId1) ?? "—",
      name2: nameMap.get(p.profileId2) ?? "—",
      note:  p.note,
    })),
  };
}

// ── Read: employees in a unit (for add-pair select) ──────────────

export async function getUnitEmployees(orgUnitId: string): Promise<UnitEmployeeOption[]> {
  const { session, orgId, isScoped } = await resolveRulesScope();
  if (isScoped && orgId) await assertUnitInScope(orgUnitId, session.user.id, orgId, isScoped);

  const aptRows = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      employeeId: employeeAppointments.employeeId,
      lastName:   users.lastName,
      firstName:  users.firstName,
    })
    .from(employeeAppointments)
    .innerJoin(employeeProfiles, eq(employeeAppointments.employeeId, employeeProfiles.id))
    .innerJoin(users, eq(employeeProfiles.userId, users.id))
    .where(and(
      eq(employeeAppointments.orgUnitId, orgUnitId),
      eq(employeeAppointments.isCurrent, true),
      orgId ? eq(employeeProfiles.organizationId, orgId) : undefined,
    )));

  const seen = new Set<string>();
  return aptRows
    .filter((r) => { if (seen.has(r.employeeId)) return false; seen.add(r.employeeId); return true; })
    .map((r) => ({
      profileId: r.employeeId,
      name:      `${r.lastName?.charAt(0) ?? ""}. ${r.firstName ?? ""}`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ── Read: org units for the rules page selector ───────────────────

export async function getOrgUnitsForRules(): Promise<Array<{ id: string; name: string }>> {
  const { session, superAdmin, orgId, isScoped } = await resolveRulesScope();

  if (isScoped && orgId) {
    const scopeIds = await getUnitScopeIds(session.user.id, orgId);
    if (scopeIds.length === 0) return [];
    return db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(and(
        eq(orgUnits.organizationId, orgId),
        eq(orgUnits.isActive, true),
        inArray(orgUnits.id, scopeIds),
      ))
      .orderBy(orgUnits.name);
  }

  return db
    .select({ id: orgUnits.id, name: orgUnits.name })
    .from(orgUnits)
    .where(and(
      orgId ? eq(orgUnits.organizationId, orgId) : undefined,
      eq(orgUnits.isActive, true),
    ))
    .orderBy(orgUnits.name);
}

// ── Write: upsert max-concurrent rule ────────────────────────────

export async function setMaxConcurrent(input: unknown): Promise<ActionResult> {
  const { session, orgId, isScoped } = await resolveRulesScope();

  const parsed = setMaxConcurrentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { orgUnitId, maxConcurrent } = parsed.data;

  const [unit] = await db
    .select({ id: orgUnits.id, organizationId: orgUnits.organizationId })
    .from(orgUnits)
    .where(eq(orgUnits.id, orgUnitId))
    .limit(1);

  if (!unit) return { ok: false, error: "Нэгж олдсонгүй." };
  if (orgId && unit.organizationId !== orgId) return { ok: false, error: "Эрх байхгүй." };
  if (isScoped && orgId) await assertUnitInScope(orgUnitId, session.user.id, orgId, isScoped);

  const effectiveOrgId = orgId ?? unit.organizationId;

  await db
    .insert(leaveOverlapRules)
    .values({
      organizationId: effectiveOrgId,
      orgUnitId,
      maxConcurrent,
      createdBy: session.user.id,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: leaveOverlapRules.orgUnitId,
      set:    { maxConcurrent, updatedAt: new Date() },
    });

  revalidatePath("/leave");
  return { ok: true, data: undefined };
}

// ── Write: add conflict pair ──────────────────────────────────────

export async function addConflictPair(input: unknown): Promise<ActionResult> {
  const { session, orgId, isScoped } = await resolveRulesScope();

  const parsed = addConflictPairSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { orgUnitId, profileId1, profileId2, note } = parsed.data;

  const [unit] = await db
    .select({ id: orgUnits.id, organizationId: orgUnits.organizationId })
    .from(orgUnits)
    .where(eq(orgUnits.id, orgUnitId))
    .limit(1);

  if (!unit) return { ok: false, error: "Нэгж олдсонгүй." };
  if (orgId && unit.organizationId !== orgId) return { ok: false, error: "Эрх байхгүй." };
  if (isScoped && orgId) await assertUnitInScope(orgUnitId, session.user.id, orgId, isScoped);

  const effectiveOrgId = orgId ?? unit.organizationId;

  // Verify both profiles belong to this organization
  const validProfiles = await withOrgOrSystem(orgId, (tx) => tx
    .select({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .where(and(
      inArray(employeeProfiles.id, [profileId1, profileId2]),
      eq(employeeProfiles.organizationId, effectiveOrgId),
    )));
  if (validProfiles.length !== 2) {
    return { ok: false, error: "Сонгосон ажилтнууд олдсонгүй эсвэл эрх байхгүй." };
  }

  // Normalize order so (A,B) and (B,A) produce the same row
  const [id1, id2] = [profileId1, profileId2].sort();

  try {
    await db.insert(leaveConflictPairs).values({
      organizationId: effectiveOrgId,
      orgUnitId,
      profileId1: id1,
      profileId2: id2,
      note: note ?? null,
      createdBy: session.user.id,
    });
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err && (err as { code: string }).code === "23505") {
      return { ok: false, error: "Энэ хоёр ажилтан аль хэдийн тэмдэглэгдсэн байна." };
    }
    throw err;
  }

  revalidatePath("/leave");
  return { ok: true, data: undefined };
}

// ── Write: remove conflict pair ───────────────────────────────────

export async function removeConflictPair(id: string): Promise<ActionResult> {
  const { session, orgId, isScoped } = await resolveRulesScope();

  const [pair] = await db
    .select({ id: leaveConflictPairs.id, organizationId: leaveConflictPairs.organizationId, orgUnitId: leaveConflictPairs.orgUnitId })
    .from(leaveConflictPairs)
    .where(eq(leaveConflictPairs.id, id))
    .limit(1);

  if (!pair) return { ok: false, error: "Тэмдэглэл олдсонгүй." };
  if (orgId && pair.organizationId !== orgId) return { ok: false, error: "Эрх байхгүй." };
  if (isScoped && orgId) await assertUnitInScope(pair.orgUnitId, session.user.id, orgId, isScoped);

  await db.delete(leaveConflictPairs).where(eq(leaveConflictPairs.id, id));

  revalidatePath("/leave");
  return { ok: true, data: undefined };
}

// ── Organization setting: minimum gap between annual leaves (Q-41) ─

export async function getLeaveGapMonths(): Promise<{ months: number; canEdit: boolean }> {
  const { orgId, isScoped } = await resolveRulesScope();
  if (!orgId) return { months: 0, canEdit: false }; // super-admin: per-org setting, edited inside the org
  const [row] = await db
    .select({ m: organizations.leaveMinGapMonths })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  return { months: row?.m ?? 0, canEdit: !isScoped };
}

export async function setLeaveGapMonths(input: unknown): Promise<ActionResult> {
  const session = await requirePermission("leave:manage"); // org-level setting (not :unit)
  const orgId = await getSessionOrgId();
  const parsed = z.object({ months: z.coerce.number({ error: m.number }).int(m.integer).min(0, m.minNumber(0)).max(24, m.maxNumber(24)) }).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  await db.update(organizations)
    .set({ leaveMinGapMonths: parsed.data.months, updatedAt: new Date() })
    .where(eq(organizations.id, orgId));
  void writeAuditLog({
    organizationId: orgId,
    actorUserId:    session.user.id,
    actorName:      session.user.name ?? null,
    action:         "leave.gap_setting_changed",
    targetType:     "organization",
    targetId:       orgId,
    summary:        parsed.data.months > 0
      ? `Ээлжийн амралт хоорондын доод зай ${parsed.data.months} сар болов`
      : "Ээлжийн амралт хоорондын доод зайг идэвхгүй болгов",
    metadata:       { months: parsed.data.months },
  });
  revalidatePath("/leave", "layout");
  return { ok: true, data: undefined };
}
