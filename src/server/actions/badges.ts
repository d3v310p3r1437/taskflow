"use server";

import { checkTierThresholds } from "@/lib/badges/tier-decision";

import { revalidatePath } from "next/cache";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  badgeDefinitions, badgeTiers, employeeBadges, badgeHistory, users,
  BADGE_TIER_COLORS,
} from "@/db/schema";
import { requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { getOrgModules } from "@/lib/modules/state";
import { computeBadgesForUsers } from "@/lib/badges/compute";
import { getBadgeMetricDef } from "@/lib/badges/metric-defs";
import { OKLCH_RE } from "@/lib/badges/color";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ──────────────────────────────────────────────────────

export type BadgeTierItem = {
  id:             string;
  tierLevel:      number;
  name:           string;
  color:          string;
  icon:           string | null;
  thresholdValue: number;
};

export type BadgeDefItem = {
  id:            string;
  key:           string;
  name:          string;
  description:   string | null;
  icon:          string | null;
  metricSource:  string;
  autoMetric:    string | null;
  metricLabel:   string | null; // харагдах метрикийн нэр (auto бол)
  isActive:      boolean;
  sortOrder:     number;
  tiers:         BadgeTierItem[];
};

// ── Schemas ────────────────────────────────────────────────────

// Preset theme-adaptive токен (var(--badge-*)) ЭСВЭЛ custom oklch(...) утга.
// color багана varchar(40) — oklch string ~26 тэмдэгт, багтана.
const colorSchema = z
  .string()
  .max(40, "Өнгө хэт урт.")
  .refine(
    (v) => (BADGE_TIER_COLORS as readonly string[]).includes(v) || OKLCH_RE.test(v),
    "Буруу өнгө.",
  );

const defUpdateSchema = z.object({
  name:        z.string().min(1, "Нэр оруулна уу.").max(100, "Нэр хамгийн ихдээ 100 тэмдэгт."),
  description: z.string().max(300, "Тайлбар хамгийн ихдээ 300 тэмдэгт.").optional(),
  icon:        z.string().max(50).optional(),
  isActive:    z.boolean(),
});

const tierUpdateSchema = z.object({
  name:           z.string().min(1, "Нэр оруулна уу.").max(100, "Нэр хамгийн ихдээ 100 тэмдэгт."),
  color:          colorSchema,
  icon:           z.string().max(50).optional(),
  // BADGE-001: ≥1 and increasing is enforced for AUTOMATIC badges in updateBadgeTier (a manual
  // badge is awarded by hand; its threshold is not used)
  thresholdValue: z.coerce.number({ message: "Босго тоо байх ёстой." }).min(0, "Босго 0-ээс багагүй."),
});

const tierCreateSchema = z.object({
  name:      z.string().min(1, "Tier нэр оруулна уу.").max(100),
  color:     colorSchema,
  icon:      z.string().max(50).optional(),
  threshold: z.coerce.number({ message: "Босго тоо байх ёстой." }).min(0), // create = manual badges only
});

const createSchema = z.object({
  name:        z.string().min(1, "Нэр оруулна уу.").max(100),
  description: z.string().max(300).optional(),
  icon:        z.string().max(50).optional(),
  tiers:       z.array(tierCreateSchema).min(1, "Дор хаяж нэг түвшин.").max(4, "Хамгийн ихдээ 4 түвшин."),
});

const revokeSchema = z.object({
  userId:  z.string().uuid("Буруу ажилтны ID."),
  badgeId: z.string().uuid("Буруу цолны ID."),
  reason:  z.string().trim().min(1, "Шалтгаан оруулна уу.").max(500, "Шалтгаан хамгийн ихдээ 500 тэмдэгт."),
});

const reorderSchema = z.array(z.string().uuid("Буруу ID.")).min(1, "Хоосон жагсаалт.");

const awardSchema = z.object({
  userId:    z.string().uuid("Буруу ажилтны ID."),
  badgeId:   z.string().uuid("Буруу цолны ID."),
  tierLevel: z.coerce.number().int().min(1, "Түвшин 1-ээс багагүй.").max(4, "Түвшин 4-өөс ихгүй."),
});

// ── Read ───────────────────────────────────────────────────────

export async function getBadgeDefinitions(): Promise<ActionResult<BadgeDefItem[]>> {
  try {
    await requirePermission("badge:manage");
    const orgId = await getSessionOrgId();

    const [defs, tiers] = await Promise.all([
      db
        .select()
        .from(badgeDefinitions)
        .where(eq(badgeDefinitions.organizationId, orgId))
        .orderBy(asc(badgeDefinitions.sortOrder), asc(badgeDefinitions.name)),
      db
        .select()
        .from(badgeTiers)
        .where(eq(badgeTiers.organizationId, orgId))
        .orderBy(asc(badgeTiers.tierLevel)),
    ]);

    const tiersByDef = new Map<string, BadgeTierItem[]>();
    for (const t of tiers) {
      const arr = tiersByDef.get(t.badgeDefinitionId) ?? [];
      arr.push({
        id: t.id, tierLevel: t.tierLevel, name: t.name, color: t.color, icon: t.icon,
        thresholdValue: Number(t.thresholdValue),
      });
      tiersByDef.set(t.badgeDefinitionId, arr);
    }

    const data: BadgeDefItem[] = defs.map((d) => ({
      id: d.id, key: d.key, name: d.name, description: d.description, icon: d.icon,
      metricSource: d.metricSource, autoMetric: d.autoMetric,
      metricLabel: d.autoMetric ? getBadgeMetricDef(d.autoMetric)?.label ?? null : null,
      isActive: d.isActive, sortOrder: d.sortOrder,
      tiers: tiersByDef.get(d.id) ?? [],
    }));

    return { ok: true, data };
  } catch {
    return { ok: false, error: "Цол ачаалахад алдаа гарлаа." };
  }
}

// ── Update definition (name/desc/icon/isActive — key/metric БИШ) ──

export async function updateBadgeDefinition(
  id: string,
  data: { name: string; description?: string; icon?: string; isActive: boolean },
): Promise<ActionResult> {
  try {
    const session = await requirePermission("badge:manage");
    const orgId = await getSessionOrgId();

    const parsed = defUpdateSchema.safeParse(data);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const [row] = await db
      .update(badgeDefinitions)
      .set({
        name:        parsed.data.name,
        description: parsed.data.description ?? null,
        icon:        parsed.data.icon ?? null,
        isActive:    parsed.data.isActive,
        updatedAt:   new Date(),
      })
      .where(and(eq(badgeDefinitions.id, id), eq(badgeDefinitions.organizationId, orgId)))
      .returning({ id: badgeDefinitions.id, name: badgeDefinitions.name });

    if (!row) return { ok: false, error: "Цол олдсонгүй." };

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "badge.definition.update", targetType: "badge_definition", targetId: id, targetLabel: row.name,
    });

    revalidatePath("/settings/badges");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Цол засахад алдаа гарлаа." };
  }
}

// ── Update tier (name/color/threshold) ─────────────────────────

export async function updateBadgeTier(
  id: string,
  data: { name: string; color: string; icon?: string; thresholdValue: number | string },
): Promise<ActionResult> {
  try {
    const session = await requirePermission("badge:manage");
    const orgId = await getSessionOrgId();

    const parsed = tierUpdateSchema.safeParse(data);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    // BADGE-001: the new threshold must keep the tiers strictly increasing
    const [cur] = await db
      .select({ badgeDefinitionId: badgeTiers.badgeDefinitionId, tierLevel: badgeTiers.tierLevel, metricSource: badgeDefinitions.metricSource })
      .from(badgeTiers)
      .innerJoin(badgeDefinitions, eq(badgeDefinitions.id, badgeTiers.badgeDefinitionId))
      .where(and(eq(badgeTiers.id, id), eq(badgeTiers.organizationId, orgId)))
      .limit(1);
    if (!cur) return { ok: false, error: "Түвшин олдсонгүй." };
    // the badge's tiers are locked so two concurrent tier edits cannot break the order together
    const outcome = await db.transaction(async (tx) => {
    const siblings = await tx
      .select({ tierLevel: badgeTiers.tierLevel, threshold: badgeTiers.thresholdValue })
      .from(badgeTiers)
      .where(and(eq(badgeTiers.badgeDefinitionId, cur.badgeDefinitionId), eq(badgeTiers.organizationId, orgId)))
      .for("update");
    const orderErr = cur.metricSource !== "auto" ? null : checkTierThresholds(siblings.map((t) => ({
      tierLevel: t.tierLevel,
      threshold: t.tierLevel === cur.tierLevel ? parsed.data.thresholdValue : Number(t.threshold),
    })));
    if (orderErr) return { orderErr };

    const [updated] = await tx
      .update(badgeTiers)
      .set({
        name:           parsed.data.name,
        color:          parsed.data.color,
        icon:           parsed.data.icon ?? null,
        thresholdValue: String(parsed.data.thresholdValue),
        updatedAt:      new Date(),
      })
      .where(and(eq(badgeTiers.id, id), eq(badgeTiers.organizationId, orgId)))
      .returning({ id: badgeTiers.id });
    return { row: updated };
    });
    if ("orderErr" in outcome && outcome.orderErr) {
      return { ok: false, error: outcome.orderErr, fieldErrors: { thresholdValue: outcome.orderErr } };
    }
    const row = "row" in outcome ? outcome.row : undefined;

    if (!row) return { ok: false, error: "Түвшин олдсонгүй." };

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "badge.tier.update", targetType: "badge_tier", targetId: id,
    });

    revalidatePath("/settings/badges");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Түвшин засахад алдаа гарлаа." };
  }
}

// ── Reorder ────────────────────────────────────────────────────

export async function reorderBadges(orderedIds: string[]): Promise<ActionResult> {
  try {
    await requirePermission("badge:manage");
    const orgId = await getSessionOrgId();

    const parsed = reorderSchema.safeParse(orderedIds);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл." };
    }
    const ids = parsed.data;

    await db.transaction(async (tx) => {
      for (let i = 0; i < ids.length; i++) {
        await tx
          .update(badgeDefinitions)
          .set({ sortOrder: i, updatedAt: new Date() })
          .where(and(eq(badgeDefinitions.id, ids[i]), eq(badgeDefinitions.organizationId, orgId)));
      }
    });

    revalidatePath("/settings/badges");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Эрэмбэ хадгалахад алдаа гарлаа." };
  }
}

// ── Create (ЗӨВХӨН manual — auto метрик кодод тогтмол) ──────────

export async function createBadgeDefinition(
  data: { name: string; description?: string; icon?: string; tiers: { name: string; color: string; icon?: string; threshold: number | string }[] },
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("badge:manage");
    const orgId = await getSessionOrgId();

    const parsed = createSchema.safeParse(data);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    // manual цолны key нь метрик холбохгүй — давхардалгүй санамсаргүй түлхүүр
    const key = `manual_${crypto.randomUUID().slice(0, 8)}`;

    const countRows = await db
      .select({ id: badgeDefinitions.id })
      .from(badgeDefinitions)
      .where(eq(badgeDefinitions.organizationId, orgId));

    const newId = await db.transaction(async (tx) => {
      const [def] = await tx
        .insert(badgeDefinitions)
        .values({
          organizationId: orgId, key, name: parsed.data.name,
          description: parsed.data.description ?? null, icon: parsed.data.icon ?? null,
          metricSource: "manual", autoMetric: null, sortOrder: countRows.length,
        })
        .returning({ id: badgeDefinitions.id });

      await tx.insert(badgeTiers).values(
        parsed.data.tiers.map((t, idx) => ({
          badgeDefinitionId: def.id, organizationId: orgId,
          tierLevel: idx + 1, name: t.name, color: t.color, icon: t.icon ?? null, thresholdValue: String(t.threshold),
        })),
      );
      return def.id;
    });

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "badge.definition.create", targetType: "badge_definition", targetId: newId, targetLabel: parsed.data.name,
    });

    revalidatePath("/settings/badges");
    return { ok: true, data: { id: newId } };
  } catch {
    return { ok: false, error: "Цол үүсгэхэд алдаа гарлаа." };
  }
}

// ── Recompute (гараар — босго өөрчилсний дараа) ────────────────

export async function recomputeBadges(): Promise<ActionResult<{ count: number }>> {
  try {
    const session = await requirePermission("badge:manage");
    const orgId = await getSessionOrgId();

    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)));

    await computeBadgesForUsers(orgId, rows.map((r) => r.id), await getOrgModules(orgId));

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "badge.recompute", summary: `${rows.length} ажилтан`,
    });

    revalidatePath("/settings/badges");
    return { ok: true, data: { count: rows.length } };
  } catch {
    return { ok: false, error: "Дахин тооцоолоход алдаа гарлаа." };
  }
}

// ── Manual award (Оны шилдэг г.м.) ─────────────────────────────

export async function awardManualBadge(
  userId: string,
  badgeId: string,
  tierLevel = 1,
): Promise<ActionResult> {
  try {
    const session = await requirePermission("badge:manage");
    const orgId = await getSessionOrgId();

    const parsed = awardSchema.safeParse({ userId, badgeId, tierLevel });
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл." };
    }
    const { userId: uid, badgeId: bid, tierLevel: lvl } = parsed.data;

    // Цол org-д хамаарах + manual эсэхийг шалгах
    const [def] = await db
      .select({ id: badgeDefinitions.id, name: badgeDefinitions.name, metricSource: badgeDefinitions.metricSource })
      .from(badgeDefinitions)
      .where(and(eq(badgeDefinitions.id, bid), eq(badgeDefinitions.organizationId, orgId)))
      .limit(1);
    if (!def) return { ok: false, error: "Цол олдсонгүй." };
    if (def.metricSource !== "manual") return { ok: false, error: "Зөвхөн гар цол олгож болно." };

    // tier тухайн цолд байгаа эсэх (org шүүлттэй — жигд DiD)
    const [tier] = await db
      .select({ tierLevel: badgeTiers.tierLevel })
      .from(badgeTiers)
      .where(and(
        eq(badgeTiers.badgeDefinitionId, bid),
        eq(badgeTiers.tierLevel, lvl),
        eq(badgeTiers.organizationId, orgId),
      ))
      .limit(1);
    if (!tier) return { ok: false, error: "Тухайн түвшин байхгүй." };

    // Хэрэглэгч org-д хамаарах эсэх
    const [target] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, uid), eq(users.organizationId, orgId)))
      .limit(1);
    if (!target) return { ok: false, error: "Ажилтан олдсонгүй." };

    await db.transaction(async (tx) => {
      await tx
        .insert(employeeBadges)
        .values({
          organizationId: orgId, userId: uid, badgeDefinitionId: bid,
          tierLevel: lvl, currentValue: String(lvl),
        })
        .onConflictDoUpdate({
          target: [employeeBadges.userId, employeeBadges.badgeDefinitionId],
          // буурахгүй — өндөр tier л хадгална
          set: { tierLevel: sql`GREATEST(${employeeBadges.tierLevel}, ${lvl})`, updatedAt: new Date() },
        });

      await tx
        .insert(badgeHistory)
        .values({ organizationId: orgId, userId: uid, badgeDefinitionId: bid, tierLevel: lvl })
        .onConflictDoNothing();
    });

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "badge.award.manual", targetType: "badge_definition", targetId: bid, targetLabel: def.name,
      metadata: { userId: uid, tierLevel: lvl },
    });

    revalidatePath("/settings/badges");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Цол олгоход алдаа гарлаа." };
  }
}

// ── Revoke (BADGE-001) ─────────────────────────────────────────
// Removes an employee's badge (e.g. one awarded through a 0 threshold). History rows stay, so a
// later legitimate award is not announced twice. An automatic badge comes back on the next daily
// run only if the employee really reaches the (corrected) threshold.

export async function revokeBadge(raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("badge:manage");
    const orgId = await getSessionOrgId();

    const parsed = revokeSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { userId: uid, badgeId: bid, reason } = parsed.data;

    const [deleted] = await db
      .delete(employeeBadges)
      .where(and(
        eq(employeeBadges.organizationId, orgId),
        eq(employeeBadges.userId, uid),
        eq(employeeBadges.badgeDefinitionId, bid),
      ))
      .returning({ tierLevel: employeeBadges.tierLevel, currentValue: employeeBadges.currentValue });
    if (!deleted) return { ok: false, error: "Энэ ажилтанд тухайн цол байхгүй." };

    const [def] = await db
      .select({ name: badgeDefinitions.name })
      .from(badgeDefinitions)
      .where(and(eq(badgeDefinitions.id, bid), eq(badgeDefinitions.organizationId, orgId)))
      .limit(1);

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "badge.revoked", targetType: "badge_definition", targetId: bid, targetLabel: def?.name ?? null,
      summary: `"${def?.name ?? "Цол"}" цолыг ажилтнаас буцаалаа`,
      metadata: { userId: uid, previousTier: deleted.tierLevel, previousValue: deleted.currentValue, reason },
    });

    revalidatePath("/settings/badges");
    revalidatePath("/my-profile");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Цол буцаахад алдаа гарлаа." };
  }
}

// ── Хэрэглэгч сонголт (гар олголтод) ───────────────────────────

export type BadgeUserOption = { id: string; displayName: string };

export async function getOrgUsersForBadge(): Promise<ActionResult<BadgeUserOption[]>> {
  try {
    await requirePermission("badge:manage");
    const orgId = await getSessionOrgId();

    const rows = await db
      .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
      .orderBy(asc(users.lastName), asc(users.firstName));

    return {
      ok: true,
      data: rows.map((r) => ({ id: r.id, displayName: `${r.lastName} ${r.firstName}` })),
    };
  } catch {
    return { ok: false, error: "Ажилтны жагсаалт ачаалахад алдаа гарлаа." };
  }
}
