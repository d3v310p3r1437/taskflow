"use server";

import { eq, and, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { requirePermission, requireAnyPermission, getSessionOrgId } from "@/lib/rbac";
import { zodFieldErrors, type ActionResult } from "./types";
import { writeAuditLog } from "@/lib/audit";
import {
  createShiftTypeSchema,
  updateShiftTypeSchema,
  assignPositionShiftSchema,
  setPositionAllowedShiftsSchema,
  type SetPositionAllowedShiftsInput,
  setEmployeeShiftSettingSchema,
  type CreateShiftTypeInput,
  type UpdateShiftTypeInput,
  type AssignPositionShiftInput,
  type SetEmployeeShiftSettingInput,
} from "@/lib/validators/shift-types";
import {
  shiftTypes,
  positionShiftTypes,
  positionAllowedShiftTypes,
  employeeShiftSettings,
  type ShiftType,
} from "@/db/schema";
import { positions } from "@/db/schema";
import { employeeProfiles, users, userOrgUnits } from "@/db/schema";

// ── Shared output types ───────────────────────────────────────

export type ShiftTypeItem = {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  isRotating: boolean;
  workHours: number;
  color: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type PositionShiftAssignment = {
  positionId: string;
  positionName: string;
  shiftTypeId: string | null;
  shiftTypeName: string | null;
  shiftTypeColor: string | null;
  /** U-18: extra shift types this position may work */
  allowedShiftTypeIds: string[];
};

export type EffectiveShift = {
  shiftTypeId: string | null;
  shiftTypeName: string | null;
  effectiveStartTime: string | null;
  effectiveEndTime: string | null;
  breakMinutes: number;
  workHours: number | null;
  isRotating: boolean;
  color: string | null;
  source: "employee" | "position" | "custom" | null;
  /** The position's own shift, also when a personal setting overrides it (preselected in the edit form). */
  positionShift: { id: string; name: string; startTime: string; endTime: string; breakMinutes: number } | null;
};

// ── Shift type CRUD ───────────────────────────────────────────

export async function listShiftTypes(): Promise<ShiftTypeItem[]> {
  await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();
  const rows = await db
    .select()
    .from(shiftTypes)
    .where(eq(shiftTypes.organizationId, orgId))
    .orderBy(shiftTypes.name);
  return rows.map((r) => ({ ...r, workHours: r.workHours ?? 0 }));
}

export async function listActiveShiftTypes(): Promise<ActionResult<ShiftTypeItem[]>> {
  await requireAnyPermission(["hr:read", "hr:read:unit", "hr:write", "schedule:manage"]);
  const orgId = await getSessionOrgId();
  const rows = await db
    .select()
    .from(shiftTypes)
    .where(and(eq(shiftTypes.organizationId, orgId), eq(shiftTypes.isActive, true)))
    .orderBy(shiftTypes.name);
  return { ok: true, data: rows.map((r) => ({ ...r, workHours: r.workHours ?? 0 })) };
}

export async function createShiftType(input: CreateShiftTypeInput): Promise<ActionResult<string>> {
  const session = await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();
  const parsed = createShiftTypeSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };

  const { name, startTime, endTime, breakMinutes, isRotating, workHours, color } = parsed.data;
  const [row] = await db
    .insert(shiftTypes)
    .values({ organizationId: orgId, name, startTime, endTime, breakMinutes, isRotating, workHours, color: color || null })
    .returning({ id: shiftTypes.id });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "schedule.shift_type_created",
    targetType: "shift_type",
    targetId: row.id,
    targetLabel: name,
    summary: `"${name}" цагийн ээлж үүсгэгдлээ`,
  });
  revalidatePath("/work-schedule");
  return { ok: true, data: row.id };
}

export async function updateShiftType(id: string, input: UpdateShiftTypeInput): Promise<ActionResult> {
  const session = await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();
  const parsed = updateShiftTypeSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };

  const { name, startTime, endTime, breakMinutes, isRotating, workHours, color } = parsed.data;
  await db
    .update(shiftTypes)
    .set({ name, startTime, endTime, breakMinutes, isRotating, workHours, color: color || null, updatedAt: new Date() })
    .where(and(eq(shiftTypes.id, id), eq(shiftTypes.organizationId, orgId)));

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "schedule.shift_type_updated",
    targetType: "shift_type",
    targetId: id,
    targetLabel: name,
    summary: `"${name}" цагийн ээлж шинэчлэгдлээ`,
  });
  revalidatePath("/work-schedule");
  return { ok: true, data: undefined };
}

export async function toggleShiftType(id: string): Promise<ActionResult> {
  const session = await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();
  const [row] = await db
    .select({ isActive: shiftTypes.isActive })
    .from(shiftTypes)
    .where(and(eq(shiftTypes.id, id), eq(shiftTypes.organizationId, orgId)));
  if (!row) return { ok: false, error: "Цагийн төрөл олдсонгүй." };

  await db
    .update(shiftTypes)
    .set({ isActive: !row.isActive, updatedAt: new Date() })
    .where(and(eq(shiftTypes.id, id), eq(shiftTypes.organizationId, orgId)));

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: !row.isActive ? "schedule.shift_type_activated" : "schedule.shift_type_deactivated",
    targetType: "shift_type",
    targetId: id,
    summary: `Цагийн ээлж ${!row.isActive ? "идэвхжүүлэгдлээ" : "идэвхгүй болгогдлоо"}`,
  });
  revalidatePath("/work-schedule");
  return { ok: true, data: undefined };
}

// ── Position → default shift assignment ──────────────────────

export async function listPositionShiftAssignments(): Promise<PositionShiftAssignment[]> {
  await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();

  const rows = await db
    .select({
      positionId:     positions.id,
      positionName:   positions.name,
      shiftTypeId:    positionShiftTypes.shiftTypeId,
      shiftTypeName:  shiftTypes.name,
      shiftTypeColor: shiftTypes.color,
    })
    .from(positions)
    .leftJoin(positionShiftTypes, eq(positionShiftTypes.positionId, positions.id))
    .leftJoin(shiftTypes, eq(shiftTypes.id, positionShiftTypes.shiftTypeId))
    .where(eq(positions.organizationId, orgId))
    .orderBy(positions.sortOrder, positions.name);

  const allowed = await db
    .select({ positionId: positionAllowedShiftTypes.positionId, shiftTypeId: positionAllowedShiftTypes.shiftTypeId })
    .from(positionAllowedShiftTypes)
    .where(eq(positionAllowedShiftTypes.organizationId, orgId));
  const byPosition = new Map<string, string[]>();
  for (const a of allowed) byPosition.set(a.positionId, [...(byPosition.get(a.positionId) ?? []), a.shiftTypeId]);

  return rows.map((r) => ({
    positionId:     r.positionId,
    positionName:   r.positionName,
    shiftTypeId:    r.shiftTypeId ?? null,
    shiftTypeName:  r.shiftTypeName ?? null,
    shiftTypeColor: r.shiftTypeColor ?? null,
    allowedShiftTypeIds: byPosition.get(r.positionId) ?? [],
  }));
}

export async function assignShiftToPosition(input: AssignPositionShiftInput): Promise<ActionResult> {
  const session = await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();
  const parsed = assignPositionShiftSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна." };

  const { positionId, shiftTypeId } = parsed.data;

  const [pos] = await db
    .select({ id: positions.id, name: positions.name })
    .from(positions)
    .where(and(eq(positions.id, positionId), eq(positions.organizationId, orgId)));
  if (!pos) return { ok: false, error: "Албан тушаал олдсонгүй." };

  if (shiftTypeId === null) {
    await db
      .delete(positionShiftTypes)
      .where(and(eq(positionShiftTypes.positionId, positionId), eq(positionShiftTypes.organizationId, orgId)));
  } else {
    const [st] = await db
      .select({ id: shiftTypes.id })
      .from(shiftTypes)
      .where(and(eq(shiftTypes.id, shiftTypeId), eq(shiftTypes.organizationId, orgId)));
    if (!st) return { ok: false, error: "Цагийн төрөл олдсонгүй." };

    await db
      .insert(positionShiftTypes)
      .values({ organizationId: orgId, positionId, shiftTypeId })
      .onConflictDoUpdate({ target: positionShiftTypes.positionId, set: { shiftTypeId } });
  }

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: shiftTypeId === null ? "schedule.position_shift_cleared" : "schedule.position_shift_assigned",
    targetType: "position",
    targetId: positionId,
    targetLabel: pos.name,
    summary: shiftTypeId === null
      ? `"${pos.name}" албан тушаалын ээлж цэвэрлэгдлээ`
      : `"${pos.name}" албан тушаалд ээлж оноогдлоо`,
    metadata: shiftTypeId ? { shiftTypeId } : undefined,
  });
  revalidatePath("/work-schedule");
  return { ok: true, data: undefined };
}

// U-18: the extra shift types a position may work — offered first in the monthly schedule cell.
export async function setPositionAllowedShifts(input: SetPositionAllowedShiftsInput): Promise<ActionResult> {
  const parsed = setPositionAllowedShiftsSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  const session = await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();
  const { positionId } = parsed.data;
  const shiftTypeIds = [...new Set(parsed.data.shiftTypeIds)];

  const [pos] = await db
    .select({ id: positions.id, name: positions.name })
    .from(positions)
    .where(and(eq(positions.id, positionId), eq(positions.organizationId, orgId)));
  if (!pos) return { ok: false, error: "Албан тушаал олдсонгүй." };

  if (shiftTypeIds.length > 0) {
    const found = await db
      .select({ id: shiftTypes.id })
      .from(shiftTypes)
      .where(and(eq(shiftTypes.organizationId, orgId), inArray(shiftTypes.id, shiftTypeIds)));
    if (found.length !== shiftTypeIds.length) return { ok: false, error: "Цагийн төрөл олдсонгүй." };
  }

  await db.transaction(async (tx) => {
    await tx
      .delete(positionAllowedShiftTypes)
      .where(and(eq(positionAllowedShiftTypes.positionId, positionId), eq(positionAllowedShiftTypes.organizationId, orgId)));
    if (shiftTypeIds.length > 0) {
      await tx
        .insert(positionAllowedShiftTypes)
        .values(shiftTypeIds.map((shiftTypeId) => ({ organizationId: orgId, positionId, shiftTypeId })))
        .onConflictDoNothing();
    }
  });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "schedule.position_allowed_shifts_set",
    targetType: "position",
    targetId: positionId,
    targetLabel: pos.name,
    summary: `"${pos.name}" албан тушаалын нэмэлт цаг: ${shiftTypeIds.length}`,
    metadata: { shiftTypeIds },
  });
  revalidatePath("/work-schedule");
  return { ok: true, data: undefined };
}

// ── Employee shift override ───────────────────────────────────

export async function setEmployeeShiftSetting(input: SetEmployeeShiftSettingInput): Promise<ActionResult> {
  const { session } = await requireAnyPermission(["hr:write", "schedule:manage"]);
  const orgId = await getSessionOrgId();
  const parsed = setEmployeeShiftSettingSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна." };

  const { employeeId, customStartTime, customEndTime } = parsed.data;
  // Normalize empty string (from select reset) to null
  const shiftTypeId = parsed.data.shiftTypeId || null;

  const [ep] = await withOrg(orgId, (tx) => tx
    .select({ id: employeeProfiles.id, lastName: users.lastName, firstName: users.firstName })
    .from(employeeProfiles)
    .innerJoin(users, eq(users.id, employeeProfiles.userId))
    .where(and(eq(employeeProfiles.id, employeeId), eq(employeeProfiles.organizationId, orgId))));
  if (!ep) return { ok: false, error: "Ажилтан олдсонгүй." };

  // Verify the override shift type belongs to the same org
  if (shiftTypeId) {
    const [st] = await db
      .select({ id: shiftTypes.id })
      .from(shiftTypes)
      .where(and(eq(shiftTypes.id, shiftTypeId), eq(shiftTypes.organizationId, orgId)));
    if (!st) return { ok: false, error: "Цагийн төрөл олдсонгүй." };
  }

  const norm = (v: string | null | undefined) => (v && v.length >= 5 ? v.slice(0, 5) : null);

  await db
    .insert(employeeShiftSettings)
    .values({
      organizationId:  orgId,
      employeeId,
      shiftTypeId:     shiftTypeId ?? null,
      customStartTime: norm(customStartTime),
      customEndTime:   norm(customEndTime),
    })
    .onConflictDoUpdate({
      target: employeeShiftSettings.employeeId,
      set: {
        shiftTypeId:     shiftTypeId ?? null,
        customStartTime: norm(customStartTime),
        customEndTime:   norm(customEndTime),
        updatedAt:       new Date(),
      },
    });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "schedule.employee_shift_set",
    targetType: "employee_profile",
    targetId: employeeId,
    targetLabel: `${ep.lastName} ${ep.firstName}`,
    summary: `"${ep.lastName} ${ep.firstName}"-ийн цагийн тохиргоо шинэчлэгдлээ`,
    metadata: { shiftTypeId },
  });
  revalidatePath("/hr");
  return { ok: true, data: undefined };
}

// ── Raw employee setting (for form defaults) ──────────────────

export type EmployeeShiftSettingData = {
  shiftTypeId:     string | null;
  customStartTime: string | null;
  customEndTime:   string | null;
};

export async function getEmployeeShiftSetting(
  employeeProfileId: string,
): Promise<ActionResult<EmployeeShiftSettingData | null>> {
  await requireAnyPermission(["hr:write", "schedule:manage"]);
  const orgId = await getSessionOrgId();
  const [setting] = await db
    .select()
    .from(employeeShiftSettings)
    .where(
      and(
        eq(employeeShiftSettings.employeeId, employeeProfileId),
        eq(employeeShiftSettings.organizationId, orgId),
      ),
    );
  if (!setting) return { ok: true, data: null };
  return {
    ok: true,
    data: {
      shiftTypeId:     setting.shiftTypeId ?? null,
      customStartTime: setting.customStartTime ? setting.customStartTime.slice(0, 5) : null,
      customEndTime:   setting.customEndTime   ? setting.customEndTime.slice(0, 5)   : null,
    },
  };
}

// ── Effective shift lookup ────────────────────────────────────
// Эрэмбэ: shiftType → employee.shiftTypeId > position.shiftTypeId > null
//          times    → employee.customStart/End > shiftType.start/End > null

export async function getEmployeeEffectiveShift(employeeProfileId: string): Promise<ActionResult<EffectiveShift>> {
  await requireAnyPermission(["hr:write", "schedule:manage"]);
  const orgId = await getSessionOrgId();

  const [ep] = await withOrg(orgId, (tx) => tx
    .select({ userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(and(eq(employeeProfiles.id, employeeProfileId), eq(employeeProfiles.organizationId, orgId))));
  if (!ep) return { ok: false, error: "Ажилтан олдсонгүй." };

  const [setting] = await db
    .select()
    .from(employeeShiftSettings)
    .where(
      and(
        eq(employeeShiftSettings.employeeId, employeeProfileId),
        eq(employeeShiftSettings.organizationId, orgId),
      ),
    );

  const [primaryUnit] = await db
    .select({ positionId: userOrgUnits.positionId })
    .from(userOrgUnits)
    .where(and(eq(userOrgUnits.userId, ep.userId), eq(userOrgUnits.isPrimary, true)));

  let positionShiftTypeId: string | null = null;
  if (primaryUnit?.positionId) {
    const [pst] = await db
      .select({ shiftTypeId: positionShiftTypes.shiftTypeId })
      .from(positionShiftTypes)
      .where(
        and(
          eq(positionShiftTypes.positionId, primaryUnit.positionId),
          eq(positionShiftTypes.organizationId, orgId),
        ),
      );
    positionShiftTypeId = pst?.shiftTypeId ?? null;
  }

  const effectiveShiftTypeId = setting?.shiftTypeId ?? positionShiftTypeId;

  const shiftIds = [...new Set([effectiveShiftTypeId, positionShiftTypeId].filter((id): id is string => !!id))];
  const shiftRows: ShiftType[] = shiftIds.length
    ? await db
        .select()
        .from(shiftTypes)
        .where(and(inArray(shiftTypes.id, shiftIds), eq(shiftTypes.organizationId, orgId)))
    : [];
  const shiftTypeRow = shiftRows.find((s) => s.id === effectiveShiftTypeId) ?? null;
  const positionRow = shiftRows.find((s) => s.id === positionShiftTypeId) ?? null;

  const effectiveStart = setting?.customStartTime ?? shiftTypeRow?.startTime ?? null;
  const effectiveEnd   = setting?.customEndTime   ?? shiftTypeRow?.endTime   ?? null;

  const source: EffectiveShift["source"] = setting?.shiftTypeId
    ? "employee"
    : setting?.customStartTime
    ? "custom"
    : positionShiftTypeId
    ? "position"
    : null;

  return {
    ok: true,
    data: {
      shiftTypeId:        effectiveShiftTypeId ?? null,
      shiftTypeName:      shiftTypeRow?.name ?? null,
      effectiveStartTime: effectiveStart ? effectiveStart.slice(0, 5) : null,
      effectiveEndTime:   effectiveEnd   ? effectiveEnd.slice(0, 5)   : null,
      breakMinutes:       shiftTypeRow?.breakMinutes ?? 0,
      workHours:          shiftTypeRow?.workHours ?? null,
      isRotating:         shiftTypeRow?.isRotating ?? false,
      color:              shiftTypeRow?.color ?? null,
      source,
      positionShift: positionRow && {
        id: positionRow.id,
        name: positionRow.name,
        startTime: positionRow.startTime.slice(0, 5),
        endTime: positionRow.endTime.slice(0, 5),
        breakMinutes: positionRow.breakMinutes,
      },
    },
  };
}
