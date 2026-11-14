"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, inArray, lte, gte } from "drizzle-orm";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  annualLeaveRequests,
  leaveOverlapRules,
  leaveConflictPairs,
  employeeProfiles,
  employeeAppointments,
  orgUnits,
  users,
} from "@/db/schema";
import { AuthError, requireSession, requireAnyPermission, requirePermission, getSessionOrgId, isSuperAdmin, getUnitScopeIds } from "@/lib/rbac";
import { setMaxConcurrentSchema, addConflictPairSchema } from "@/lib/validators/leave-rules";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────────

export type ConflictResult = {
  exceedsMax:          boolean;
  approvedCount:       number;
  pendingCount:        number;
  maxConcurrent:       number | null;
  conflictPairWarnings: Array<{ name: string; status: "approved" | "pending" }>;
};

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

// ── Internal conflict-check core ──────────────────────────────────

async function checkConflictsCore(
  orgId:            string, // the employee's organization (RLS context for annual_leave_requests)
  orgUnitId:        string,
  startDate:        string,
  endDate:          string,
  excludeProfileId: string | null,
): Promise<ConflictResult> {
  // 1. Max-concurrent rule for this unit
  const [rule] = await db
    .select({ maxConcurrent: leaveOverlapRules.maxConcurrent })
    .from(leaveOverlapRules)
    .where(eq(leaveOverlapRules.orgUnitId, orgUnitId))
    .limit(1);

  const maxConcurrent = rule?.maxConcurrent ?? null;

  // 2. All current employees in the unit (deduplicated, excluding self)
  const aptRows = await db
    .select({ employeeId: employeeAppointments.employeeId })
    .from(employeeAppointments)
    .where(and(
      eq(employeeAppointments.orgUnitId, orgUnitId),
      eq(employeeAppointments.isCurrent, true),
    ));

  const unitProfileIds = [...new Set(aptRows.map((a) => a.employeeId))]
    .filter((id) => id !== excludeProfileId);

  let approvedCount = 0;
  let pendingCount  = 0;

  if (unitProfileIds.length > 0) {
    // 3. Overlapping approved + pending leaves (unique employees, not unique rows)
    const leaveRows = await withOrg(orgId, (tx) => tx
      .select({
        employeeId: annualLeaveRequests.employeeId,
        status:     annualLeaveRequests.status,
      })
      .from(annualLeaveRequests)
      .where(and(
        inArray(annualLeaveRequests.employeeId, unitProfileIds),
        inArray(annualLeaveRequests.status, ["approved", "pending"]),
        lte(annualLeaveRequests.startDate, endDate),
        gte(annualLeaveRequests.endDate, startDate),
      )));

    const approvedProfiles = new Set(leaveRows.filter((r) => r.status === "approved").map((r) => r.employeeId));
    const pendingProfiles  = new Set(leaveRows.filter((r) => r.status === "pending").map((r) => r.employeeId));
    approvedCount = approvedProfiles.size;
    pendingCount  = pendingProfiles.size;
  }

  // 4. Conflict pairs for this employee
  const conflictPairWarnings: ConflictResult["conflictPairWarnings"] = [];

  if (excludeProfileId) {
    const pairs = await db
      .select({ profileId1: leaveConflictPairs.profileId1, profileId2: leaveConflictPairs.profileId2 })
      .from(leaveConflictPairs)
      .where(and(
        eq(leaveConflictPairs.orgUnitId, orgUnitId),
        or(
          eq(leaveConflictPairs.profileId1, excludeProfileId),
          eq(leaveConflictPairs.profileId2, excludeProfileId),
        ),
      ));

    const pairedIds = [...new Set(pairs.map((p) =>
      p.profileId1 === excludeProfileId ? p.profileId2 : p.profileId1,
    ))];

    if (pairedIds.length > 0) {
      const pairedLeaves = await withOrg(orgId, (tx) => tx
        .select({ employeeId: annualLeaveRequests.employeeId, status: annualLeaveRequests.status })
        .from(annualLeaveRequests)
        .where(and(
          inArray(annualLeaveRequests.employeeId, pairedIds),
          inArray(annualLeaveRequests.status, ["approved", "pending"]),
          lte(annualLeaveRequests.startDate, endDate),
          gte(annualLeaveRequests.endDate, startDate),
        )));

      if (pairedLeaves.length > 0) {
        const nameRows = await db
          .select({ id: employeeProfiles.id, lastName: users.lastName, firstName: users.firstName })
          .from(employeeProfiles)
          .innerJoin(users, eq(employeeProfiles.userId, users.id))
          .where(inArray(employeeProfiles.id, [...new Set(pairedLeaves.map((r) => r.employeeId))]));

        const nameMap = new Map(nameRows.map((r) => [
          r.id,
          `${r.lastName?.charAt(0) ?? ""}. ${r.firstName ?? ""}`,
        ]));

        for (const leave of pairedLeaves) {
          const name = nameMap.get(leave.employeeId);
          if (name) {
            conflictPairWarnings.push({ name, status: leave.status as "approved" | "pending" });
          }
        }
      }
    }
  }

  return {
    exceedsMax: maxConcurrent !== null && approvedCount >= maxConcurrent,
    approvedCount,
    pendingCount,
    maxConcurrent,
    conflictPairWarnings,
  };
}

// ── Public: check for the logged-in employee (request flow) ──────

export async function checkLeaveConflictsAsEmployee(params: {
  startDate: string;
  endDate:   string;
}): Promise<ConflictResult | null> {
  const session = await requireSession();

  const [profile] = await db
    .select({ id: employeeProfiles.id, organizationId: employeeProfiles.organizationId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.userId, session.user.id))
    .limit(1);

  if (!profile) return null;

  // Primary org unit: prefer "undsen", fall back to first current
  const apts = await db
    .select({
      orgUnitId:          employeeAppointments.orgUnitId,
      appointmentSubtype: employeeAppointments.appointmentSubtype,
    })
    .from(employeeAppointments)
    .where(and(
      eq(employeeAppointments.employeeId, profile.id),
      eq(employeeAppointments.isCurrent, true),
    ));

  const primary = apts.find((a) => a.appointmentSubtype === "undsen") ?? apts[0];
  if (!primary?.orgUnitId) return null;

  return checkConflictsCore(profile.organizationId, primary.orgUnitId, params.startDate, params.endDate, profile.id);
}

// ── Public: check for a specific profile (HR grant/approve flow) ─

export async function checkLeaveConflictsForProfile(params: {
  profileId:  string;
  orgUnitId?: string | null;
  startDate:  string;
  endDate:    string;
}): Promise<ConflictResult | null> {
  const session    = await requirePermission("hr:read");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const [profile] = await db
    .select({ organizationId: employeeProfiles.organizationId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, params.profileId))
    .limit(1);

  if (!profile) return null;
  if (orgId && profile.organizationId !== orgId) return null;

  let orgUnitId = params.orgUnitId ?? null;

  if (!orgUnitId) {
    const apts = await db
      .select({
        orgUnitId:          employeeAppointments.orgUnitId,
        appointmentSubtype: employeeAppointments.appointmentSubtype,
      })
      .from(employeeAppointments)
      .where(and(
        eq(employeeAppointments.employeeId, params.profileId),
        eq(employeeAppointments.isCurrent, true),
      ));
    const primary = apts.find((a) => a.appointmentSubtype === "undsen") ?? apts[0];
    orgUnitId = primary?.orgUnitId ?? null;
  }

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

  const nameRows = await db
    .select({ id: employeeProfiles.id, lastName: users.lastName, firstName: users.firstName })
    .from(employeeProfiles)
    .innerJoin(users, eq(employeeProfiles.userId, users.id))
    .where(inArray(employeeProfiles.id, profileIds));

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

  const aptRows = await db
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
    ));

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

  revalidatePath("/leave/rules");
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
  const validProfiles = await db
    .select({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .where(and(
      inArray(employeeProfiles.id, [profileId1, profileId2]),
      eq(employeeProfiles.organizationId, effectiveOrgId),
    ));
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

  revalidatePath("/leave/rules");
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

  revalidatePath("/leave/rules");
  return { ok: true, data: undefined };
}
