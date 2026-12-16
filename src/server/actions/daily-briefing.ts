"use server";

import { revalidatePath } from "next/cache";
import { eq, and, sql, gte, lte, inArray, desc } from "drizzle-orm";
import { writeAuditLog } from "@/lib/audit";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  orgVision,
  safetyBriefings,
  briefingAcknowledgments,
  orgUnits,
  userOrgUnits,
  users,
  employeeProfiles,
  positions,
  publicHolidays,
} from "@/db/schema";
import {
  requirePermission,
  requireAnyPermission,
  requireSession,
  getSessionOrgId,
  getMyPermissions,
  getUnitScopeIds,
  AuthError,
  allowWhileGated,
} from "@/lib/rbac";
import { z } from "zod";
import { alias } from "drizzle-orm/pg-core";
import { upsertVisionSchema, upsertSafetyBriefingSchema } from "@/lib/validators/briefings";

/** BRIEF-004: аль ч томилгоо (үндсэн join-оос тусдаа) */
const anyMembership = alias(userOrgUnits, "any_membership");
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { sanitizeHtml } from "@/lib/sanitize";
import { ubToday } from "@/lib/utils/tz";
import { isValidDateStr } from "@/lib/utils/tz";
import { orgPeopleOrderBy } from "@/lib/utils/employee-order";
import { generateDates, calcBriefingStats } from "@/lib/briefing/report-stats";
import { requireModule } from "@/lib/modules/state";

// ── Types ──────────────────────────────────────────────────────

export type VisionData = {
  visionContent:  string | null;
  missionContent: string | null;
  version:        number;
};

export type BriefingData = {
  content:  string | null;
  version:  number;
  orgUnitId: string;
};

export type MyBriefingData = {
  shouldShow: boolean;
  vision:     VisionData | null;
  briefing:   BriefingData | null;
};

export type SafetyBriefingRow = {
  id:        string;
  orgUnitId: string;
  unitName:  string;
  content:   string | null;
  version:   number;
  updatedAt: Date;
};

// ── Helpers ────────────────────────────────────────────────────

function todayStr(): string {
  return ubToday(); // BRIEF-006: UB calendar day, not the server TZ
}

function hasContent(v: VisionData | null): boolean {
  return !!v && !!(v.visionContent?.trim() || v.missionContent?.trim());
}

function hasBriefingContent(b: BriefingData | null): boolean {
  return !!b && !!b.content?.trim();
}

// ── getMyBriefing ──────────────────────────────────────────────

export async function getMyBriefing(): Promise<MyBriefingData> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  await requireModule("briefings");
  const session = await requireSession();
  const userId  = session.user.id;
  const orgId   = await getSessionOrgId();
  const today   = todayStr();

  // Fetch vision, primary unit briefing, and today's ack in parallel
  const primaryUnitRow = await db
    .select({ orgUnitId: userOrgUnits.orgUnitId })
    .from(userOrgUnits)
    .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isPrimary, true)))
    .limit(1)
    .then((r) => r[0] ?? null);

  const [visionRow, briefingRow, ackRow] = await Promise.all([
    db
      .select()
      .from(orgVision)
      .where(eq(orgVision.organizationId, orgId))
      .limit(1)
      .then((r) => r[0] ?? null),

    primaryUnitRow
      ? db
          .select()
          .from(safetyBriefings)
          .where(and(eq(safetyBriefings.orgUnitId, primaryUnitRow.orgUnitId), eq(safetyBriefings.organizationId, orgId)))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),

    db
      .select()
      .from(briefingAcknowledgments)
      .where(and(eq(briefingAcknowledgments.userId, userId), eq(briefingAcknowledgments.ackDate, today)))
      .limit(1)
      .then((r) => r[0] ?? null),
  ]);

  const vision: VisionData | null = visionRow
    ? { visionContent: visionRow.visionContent, missionContent: visionRow.missionContent, version: visionRow.version }
    : null;

  const briefing: BriefingData | null = briefingRow
    ? { content: briefingRow.content, version: briefingRow.version, orgUnitId: briefingRow.orgUnitId }
    : null;

  const showVision   = hasContent(vision);
  const showBriefing = hasBriefingContent(briefing);

  if (!showVision && !showBriefing) {
    return { shouldShow: false, vision: null, briefing: null };
  }

  if (!ackRow) {
    return { shouldShow: true, vision: showVision ? vision : null, briefing: showBriefing ? briefing : null };
  }

  const visionChanged   = showVision   && (ackRow.visionVersion   ?? -1) < (vision!.version);
  const briefingChanged = showBriefing && (ackRow.briefingVersion ?? -1) < (briefing!.version);

  return {
    shouldShow: visionChanged || briefingChanged,
    vision:     showVision   ? vision   : null,
    briefing:   showBriefing ? briefing : null,
  };
}

// ── acknowledgeBriefing ────────────────────────────────────────

export async function acknowledgeBriefing(
  /** BRIEF-002: the versions the user actually saw in the modal */
  seen?: { visionVersion?: number | null; briefingVersion?: number | null },
): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("briefings");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();
    const today   = todayStr();

    await db.transaction(async (tx) => {
      const primaryUnitRow = await tx
        .select({ orgUnitId: userOrgUnits.orgUnitId })
        .from(userOrgUnits)
        .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isPrimary, true)))
        .limit(1)
        .then((r) => r[0] ?? null);

      const [visionRow, briefingRow] = await Promise.all([
        tx.select({ version: orgVision.version })
          .from(orgVision)
          .where(eq(orgVision.organizationId, orgId))
          .limit(1)
          .then((r) => r[0] ?? null),

        primaryUnitRow
          ? tx.select({ version: safetyBriefings.version })
              .from(safetyBriefings)
              .where(and(
                eq(safetyBriefings.orgUnitId, primaryUnitRow.orgUnitId),
                eq(safetyBriefings.organizationId, orgId),
              ))
              .limit(1)
              .then((r) => r[0] ?? null)
          : Promise.resolve(null),
      ]);

      // BRIEF-002: record what was SEEN — if an admin published a newer version while the modal was
      // open, the older seen version is stored and the modal shows again with the new content.
      const pick = (current: number | null, saw: unknown) =>
        current === null ? null : (typeof saw === "number" && Number.isInteger(saw) && saw >= 0) ? Math.min(current, saw) : current;
      const visionVersion   = pick(visionRow?.version ?? null, seen?.visionVersion);
      const briefingVersion = pick(briefingRow?.version ?? null, seen?.briefingVersion);

      await tx
        .insert(briefingAcknowledgments)
        .values({
          organizationId:  orgId,
          userId,
          orgUnitId:       primaryUnitRow?.orgUnitId ?? null,
          ackDate:         today,
          visionVersion,
          briefingVersion,
        })
        .onConflictDoUpdate({
          target:  [briefingAcknowledgments.userId, briefingAcknowledgments.ackDate],
          set:     { visionVersion, briefingVersion },
        });
    });

    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    return { ok: false, error: "Бүртгэхэд алдаа гарлаа." };
  }
}

// ── upsertVision ───────────────────────────────────────────────

export async function upsertVision(input: unknown): Promise<ActionResult> {
  try {
    await requireModule("briefings");
    const session = await requirePermission("vision:manage"); // Q-21
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const parsed = upsertVisionSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const visionContent  = sanitizeHtml(parsed.data.visionContent);
    const missionContent = sanitizeHtml(parsed.data.missionContent);

    await db
      .insert(orgVision)
      .values({ organizationId: orgId, visionContent, missionContent, updatedBy: userId })
      .onConflictDoUpdate({
        target: orgVision.organizationId,
        set: {
          visionContent,
          missionContent,
          updatedBy: userId,
          updatedAt: new Date(),
          version:   sql`${orgVision.version} + 1`,
        },
      });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "vision.updated",
      targetType: "org_vision",
      targetId: orgId,
      summary: `Байгууллагын эрхэм зорилго шинэчлэгдлээ`,
    });
    revalidatePath("/settings/vision");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    return { ok: false, error: "Хадгалахад алдаа гарлаа." };
  }
}

// ── upsertSafetyBriefing ───────────────────────────────────────

export async function upsertSafetyBriefing(input: unknown): Promise<ActionResult> {
  try {
    const { session, grantedKeys } = await requireAnyPermission(["safety:manage", "safety:manage:unit"]);
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const parsed = upsertSafetyBriefingSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const { orgUnitId } = parsed.data;
    const content = sanitizeHtml(parsed.data.content);

    // :unit scope — verify target unit is within user's scope
    const isScoped = !grantedKeys.includes("safety:manage");
    if (isScoped) {
      const scopeIds = await getUnitScopeIds(userId, orgId);
      if (!scopeIds.includes(orgUnitId)) {
        return { ok: false, error: "Энэ нэгжид хандах эрх байхгүй." };
      }
    }

    // Verify the unit belongs to this org
    const [unitRow] = await db
      .select({ id: orgUnits.id })
      .from(orgUnits)
      .where(and(eq(orgUnits.id, orgUnitId), eq(orgUnits.organizationId, orgId)))
      .limit(1);

    if (!unitRow) return { ok: false, error: "Нэгж олдсонгүй." };

    await db
      .insert(safetyBriefings)
      .values({ organizationId: orgId, orgUnitId, content, updatedBy: userId })
      .onConflictDoUpdate({
        target: safetyBriefings.orgUnitId,
        set: {
          content,
          updatedBy: userId,
          updatedAt: new Date(),
          version:   sql`${safetyBriefings.version} + 1`,
        },
      });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "safety_briefing.updated",
      targetType: "safety_briefing",
      targetId: orgUnitId,
      summary: `Аюулгүй ажиллагааны мэдээлэл шинэчлэгдлээ`,
      metadata: { orgUnitId },
    });
    revalidatePath("/settings/safety");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    return { ok: false, error: "Хадгалахад алдаа гарлаа." };
  }
}

// ── getSafetyBriefings ─────────────────────────────────────────

export async function getSafetyBriefings(): Promise<{
  units: { id: string; name: string }[];
  briefings: SafetyBriefingRow[];
}> {
  const { session, grantedKeys } = await requireAnyPermission(["safety:manage", "safety:manage:unit"]);
  const orgId  = await getSessionOrgId();
  const userId = session.user.id;

  // :unit scope — restrict to user's own units + descendants
  const isScoped = !grantedKeys.includes("safety:manage");
  let scopeUnitIds: string[] | null = null;
  if (isScoped) {
    scopeUnitIds = await getUnitScopeIds(userId, orgId);
    if (scopeUnitIds.length === 0) return { units: [], briefings: [] };
  }

  const [units, briefings] = await Promise.all([
    db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(
        and(
          eq(orgUnits.organizationId, orgId),
          eq(orgUnits.isActive, true),
          scopeUnitIds !== null ? inArray(orgUnits.id, scopeUnitIds) : undefined,
        )
      )
      .orderBy(orgUnits.orderIndex, orgUnits.name),

    db
      .select({
        id:        safetyBriefings.id,
        orgUnitId: safetyBriefings.orgUnitId,
        unitName:  orgUnits.name,
        content:   safetyBriefings.content,
        version:   safetyBriefings.version,
        updatedAt: safetyBriefings.updatedAt,
      })
      .from(safetyBriefings)
      .innerJoin(orgUnits, eq(safetyBriefings.orgUnitId, orgUnits.id))
      .where(
        and(
          eq(safetyBriefings.organizationId, orgId),
          scopeUnitIds !== null ? inArray(safetyBriefings.orgUnitId, scopeUnitIds) : undefined,
        )
      ),
  ]);

  return { units, briefings };
}

// ── getVision ──────────────────────────────────────────────────

export async function getVision(): Promise<VisionData | null> {
  await requireModule("briefings");
  await requirePermission("vision:manage"); // Q-21
  const orgId = await getSessionOrgId();
  const [row] = await db
    .select()
    .from(orgVision)
    .where(eq(orgVision.organizationId, orgId))
    .limit(1);
  if (!row) return null;
  return { visionContent: row.visionContent, missionContent: row.missionContent, version: row.version };
}

// ── getBriefingReport ──────────────────────────────────────────

const briefingReportInputSchema = z.object({
  // BRIEF-001: a real calendar date (the regex alone let 2025-13-45 through)
  startDate: z.string().refine(isValidDateStr),
  endDate:   z.string().refine(isValidDateStr),
  unitId:    z.string().uuid().optional().nullable(),
});

export type DayStat = {
  date:   string;
  acked:  number;
  total:  number;
  pct:    number;
};

export type EmployeeRow = {
  userId:     string;
  name:       string;
  unitName:   string | null;
  ackedDates: string[];
};

export type BriefingReportData = {
  dates:     string[];
  dailyStats: DayStat[];
  employees: EmployeeRow[];
  summary: {
    totalEmployees: number;
    avgPct:         number;
    todayAcked:     number;
    todayPct:       number | null;
  };
  units: { id: string; name: string; count: number }[];
  scope: "org" | "unit" | "self";
};

export async function getBriefingReport(input: unknown): Promise<BriefingReportData> {
  await requireModule("briefings");
  const session = await requireSession();
  const userId  = session.user.id;
  const orgId   = await getSessionOrgId();

  const parsed = briefingReportInputSchema.safeParse(input);
  if (!parsed.success) throw new Error("Оролт буруу.");

  const { startDate, endDate, unitId } = parsed.data;

  const startMs = new Date(startDate).getTime();
  const endMs   = new Date(endDate).getTime();
  if (endMs < startMs) throw new Error("Дуусах огноо эхлэх огноогоос өмнө байна.");
  if (endMs - startMs > 90 * 24 * 60 * 60 * 1000) throw new Error("Огнооны хязгаар 90 хоногоос ихгүй байна.");

  const perms = await getMyPermissions();
  const hasHrRead           = perms.includes("*") || perms.includes("briefing:report"); // D-28 (was hr:read)
  const hasBriefingUnit     = perms.includes("briefing:report:unit");
  const hasSafetyManage     = perms.includes("*") || perms.includes("safety:manage");

  // Priority: briefing:report (all) > briefing:report:unit (unit+descendants) >
  //           safety:manage (isManager units) > self-only > FORBIDDEN
  let scopeUnitIds: string[] | null = null;
  let isSelf = false;

  if (!hasHrRead) {
    if (hasBriefingUnit) {
      scopeUnitIds = await getUnitScopeIds(userId, orgId);
    } else if (hasSafetyManage) {
      const managed = await db
        .select({ orgUnitId: userOrgUnits.orgUnitId })
        .from(userOrgUnits)
        .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isManager, true)));
      scopeUnitIds = managed.map((r) => r.orgUnitId);
    } else {
      // Any authenticated user sees their own row only
      isSelf = true;
    }
  }

  // Apply unitId filter (ignored for self-scope)
  let effectiveUnitIds: string[] | null = scopeUnitIds;
  if (unitId && !isSelf) {
    if (scopeUnitIds !== null && !scopeUnitIds.includes(unitId)) {
      throw new AuthError("FORBIDDEN", "Энэ нэгжийн тайланг харах эрх байхгүй.");
    }
    const [unitRow] = await db
      .select({ id: orgUnits.id })
      .from(orgUnits)
      .where(and(eq(orgUnits.id, unitId), eq(orgUnits.organizationId, orgId)))
      .limit(1);
    if (!unitRow) throw new AuthError("FORBIDDEN", "Нэгж олдсонгүй.");
    effectiveUnitIds = [unitId];
  }

  const dates = generateDates(startDate, endDate);

  // Early return if scope resolves to empty units (but not self)
  if (!isSelf && effectiveUnitIds !== null && effectiveUnitIds.length === 0) {
    return {
      dates,
      dailyStats: dates.map((d) => ({ date: d, acked: 0, total: 0, pct: 0 })),
      employees:  [],
      summary:    { totalEmployees: 0, avgPct: 0, todayAcked: 0, todayPct: null },
      units:      [],
      scope:      "unit",
    };
  }

  // Units for dropdown — empty for self-scope
  let unitList: { id: string; name: string; count: number }[] = [];
  if (!isSelf) {
    const rawUnits = await db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(
        and(
          eq(orgUnits.organizationId, orgId),
          eq(orgUnits.isActive, true),
          scopeUnitIds !== null && scopeUnitIds.length > 0
            ? inArray(orgUnits.id, scopeUnitIds)
            : undefined,
        )
      )
      .orderBy(orgUnits.orderIndex, orgUnits.name);

    if (rawUnits.length > 0) {
      const unitIds = rawUnits.map((u) => u.id);
      const countRows = await withOrg(orgId, (tx) => tx
        .select({
          orgUnitId: userOrgUnits.orgUnitId,
          cnt: sql<number>`COUNT(DISTINCT ${userOrgUnits.userId})::int`,
        })
        .from(userOrgUnits)
        .innerJoin(
          employeeProfiles,
          and(
            eq(employeeProfiles.userId, userOrgUnits.userId),
            eq(employeeProfiles.organizationId, orgId),
            eq(employeeProfiles.profileStatus, "active"),
          ),
        )
        .innerJoin(users, and(eq(users.id, userOrgUnits.userId), eq(users.isActive, true)))
        .where(inArray(userOrgUnits.orgUnitId, unitIds))
        .groupBy(userOrgUnits.orgUnitId));

      const countMap = new Map(countRows.map((r) => [r.orgUnitId, r.cnt]));
      unitList = rawUnits.map((u) => ({ ...u, count: countMap.get(u.id) ?? 0 }));
    }
  }

  // Active employees in scope
  const empRows = await withOrg(orgId, (tx) => tx
    .select({
      userId:    users.id,
      firstName: users.firstName,
      lastName:  users.lastName,
      unitName:  orgUnits.name,
    })
    .from(users)
    .innerJoin(employeeProfiles, and(
      eq(employeeProfiles.userId, users.id),
      eq(employeeProfiles.profileStatus, "active"),
    ))
    .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
    .leftJoin(orgUnits, eq(orgUnits.id, userOrgUnits.orgUnitId))
    .leftJoin(positions, eq(positions.id, userOrgUnits.positionId))
    .where(
      and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        // BRIEF-004 / Q-31: нэгжийн шүүлт аль ч томилгоогоор (dropdown-ы тоотой ижил); харуулах нэгж = үндсэн
        isSelf
          ? eq(users.id, userId)
          : effectiveUnitIds !== null
            ? (effectiveUnitIds.length === 0
                ? sql`false`
                : inArray(users.id, db.select({ id: anyMembership.userId }).from(anyMembership)
                    .where(inArray(anyMembership.orgUnitId, effectiveUnitIds))))
            : undefined,
      )
    )
    .orderBy(...orgPeopleOrderBy()));

  // Ack records for these employees in range
  const empIds = empRows.map((e) => e.userId);
  const ackRows = empIds.length > 0
    ? await db
        .select({
          userId:  briefingAcknowledgments.userId,
          ackDate: briefingAcknowledgments.ackDate,
        })
        .from(briefingAcknowledgments)
        .where(
          and(
            eq(briefingAcknowledgments.organizationId, orgId),
            gte(briefingAcknowledgments.ackDate, startDate),
            lte(briefingAcknowledgments.ackDate, endDate),
            inArray(briefingAcknowledgments.userId, empIds),
          )
        )
    : [];

  // Build lookup maps
  const ackMap = new Map<string, Set<string>>();
  const dayAckCount = new Map<string, number>();
  for (const row of ackRows) {
    if (!ackMap.has(row.userId)) ackMap.set(row.userId, new Set());
    ackMap.get(row.userId)!.add(row.ackDate);
    dayAckCount.set(row.ackDate, (dayAckCount.get(row.ackDate) ?? 0) + 1);
  }

  const totalEmployees = empRows.length;
  const today = todayStr();

  const holidayRows = await db
    .select({ d: publicHolidays.holidayDate })
    .from(publicHolidays)
    .where(and(
      eq(publicHolidays.organizationId, orgId),
      gte(publicHolidays.holidayDate, startDate),
      lte(publicHolidays.holidayDate, endDate),
    ));
  const { dailyStats, avgPct, todayAcked, todayPct } = calcBriefingStats(
    dates, dayAckCount, totalEmployees, today, new Set(holidayRows.map((h) => h.d)),
  );

  const employees: EmployeeRow[] = empRows.map((e) => ({
    userId:     e.userId,
    name:       `${e.lastName} ${e.firstName}`.trim(),
    unitName:   e.unitName ?? null,
    ackedDates: Array.from(ackMap.get(e.userId) ?? []),
  }));

  return {
    dates,
    dailyStats,
    employees,
    summary: { totalEmployees, avgPct, todayAcked, todayPct },
    units:   unitList,
    scope:   hasHrRead ? "org" : isSelf ? "self" : "unit",
  };
}

// ── getMyAckHistory ────────────────────────────────────────────

export async function getMyAckHistory(): Promise<{ ackDate: string; createdAt: Date }[]> {
  await requireModule("briefings");
  const session = await requireSession();
  const orgId   = await getSessionOrgId();
  return db
    .select({
      ackDate:   briefingAcknowledgments.ackDate,
      createdAt: briefingAcknowledgments.createdAt,
    })
    .from(briefingAcknowledgments)
    .where(
      and(
        eq(briefingAcknowledgments.userId, session.user.id),
        eq(briefingAcknowledgments.organizationId, orgId),
      )
    )
    .orderBy(desc(briefingAcknowledgments.ackDate))
    .limit(365);
}
