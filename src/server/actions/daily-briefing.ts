"use server";

import { revalidatePath } from "next/cache";
import { eq, and, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  orgVision,
  safetyBriefings,
  briefingAcknowledgments,
  orgUnits,
  userOrgUnits,
} from "@/db/schema";
import {
  requirePermission,
  requireSession,
  getSessionOrgId,
  AuthError,
} from "@/lib/rbac";
import { upsertVisionSchema, upsertSafetyBriefingSchema } from "@/lib/validators/briefings";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { sanitizeHtml } from "@/lib/sanitize";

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
  return new Date().toISOString().split("T")[0];
}

function hasContent(v: VisionData | null): boolean {
  return !!v && !!(v.visionContent?.trim() || v.missionContent?.trim());
}

function hasBriefingContent(b: BriefingData | null): boolean {
  return !!b && !!b.content?.trim();
}

// ── getMyBriefing ──────────────────────────────────────────────

export async function getMyBriefing(): Promise<MyBriefingData> {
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

export async function acknowledgeBriefing(): Promise<ActionResult> {
  try {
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

      const visionVersion   = visionRow?.version   ?? null;
      const briefingVersion = briefingRow?.version  ?? null;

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
    const session = await requirePermission("organizations:update");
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

    revalidatePath("/vision");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    return { ok: false, error: "Хадгалахад алдаа гарлаа." };
  }
}

// ── upsertSafetyBriefing ───────────────────────────────────────

export async function upsertSafetyBriefing(input: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("safety:manage");
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const parsed = upsertSafetyBriefingSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const { orgUnitId } = parsed.data;
    const content = sanitizeHtml(parsed.data.content);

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

    revalidatePath("/safety-briefings");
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
  await requirePermission("safety:manage");
  const orgId = await getSessionOrgId();

  const [units, briefings] = await Promise.all([
    db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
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
      .where(eq(safetyBriefings.organizationId, orgId)),
  ]);

  return { units, briefings };
}

// ── getVision ──────────────────────────────────────────────────

export async function getVision(): Promise<VisionData | null> {
  await requirePermission("organizations:update");
  const orgId = await getSessionOrgId();
  const [row] = await db
    .select()
    .from(orgVision)
    .where(eq(orgVision.organizationId, orgId))
    .limit(1);
  if (!row) return null;
  return { visionContent: row.visionContent, missionContent: row.missionContent, version: row.version };
}
