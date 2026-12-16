"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  badgeDefinitions, badgeTiers, employeeBadges, userBadgeSettings,
} from "@/db/schema/badges";
import { requireSession, getSessionOrgId, allowWhileGated } from "@/lib/rbac";
import { getBadgeMetricDef } from "@/lib/badges/metric-defs";
import { computeBadgeProgress } from "@/lib/badges/progress";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

// ── Types ──────────────────────────────────────────────────────

export type MyBadgeItem = {
  badgeId:      string;
  key:          string;
  name:         string;
  icon:         string | null;
  description:  string | null;
  tierLevel:    number;   // авсан tier
  tierName:     string;
  tierColor:    string;   // CSS var токен
  tierIcon:     string | null; // tier чимэглэл icon (lucide нэр эсвэл эможи)
  currentValue: number;
  awardedAt:    string;   // ISO
  isHidden:     boolean;
  unit:         "year" | "count" | null;
  // ахиц
  isMaxTier:     boolean;
  progressPct:   number;   // 0–100
  stars:         number;   // 0–5
  nextThreshold: number | null;
  remaining:     number | null;
};

export type MyBadgesData = {
  badges:          MyBadgeItem[];
  badgesVisible:   boolean;
  featuredBadgeId: string | null;
};

// ── Internal builder (нэг хэрэглэгчийн цолыг угсрах) ────────────

async function buildBadgeItems(
  orgId: string,
  userId: string,
  opts: { includeHidden: boolean },
): Promise<MyBadgeItem[]> {
  const rows = await db
    .select({
      badgeId:      employeeBadges.badgeDefinitionId,
      tierLevel:    employeeBadges.tierLevel,
      currentValue: employeeBadges.currentValue,
      awardedAt:    employeeBadges.awardedAt,
      isHidden:     employeeBadges.isHidden,
      key:          badgeDefinitions.key,
      name:         badgeDefinitions.name,
      icon:         badgeDefinitions.icon,
      description:  badgeDefinitions.description,
      autoMetric:   badgeDefinitions.autoMetric,
      sortOrder:    badgeDefinitions.sortOrder,
    })
    .from(employeeBadges)
    .innerJoin(badgeDefinitions, eq(badgeDefinitions.id, employeeBadges.badgeDefinitionId))
    .where(and(
      eq(employeeBadges.organizationId, orgId),
      eq(employeeBadges.userId, userId),
      eq(badgeDefinitions.isActive, true),
    ))
    .orderBy(asc(badgeDefinitions.sortOrder), asc(badgeDefinitions.name));

  const visible = opts.includeHidden ? rows : rows.filter((r) => !r.isHidden);
  if (visible.length === 0) return [];

  const defIds = visible.map((r) => r.badgeId);
  const tierRows = await db
    .select({
      badgeDefinitionId: badgeTiers.badgeDefinitionId,
      tierLevel:         badgeTiers.tierLevel,
      name:              badgeTiers.name,
      color:             badgeTiers.color,
      icon:              badgeTiers.icon,
      thresholdValue:    badgeTiers.thresholdValue,
    })
    .from(badgeTiers)
    .where(and(eq(badgeTiers.organizationId, orgId), inArray(badgeTiers.badgeDefinitionId, defIds)))
    .orderBy(asc(badgeTiers.tierLevel));

  const tiersByDef = new Map<string, typeof tierRows>();
  for (const t of tierRows) {
    const arr = tiersByDef.get(t.badgeDefinitionId) ?? [];
    arr.push(t);
    tiersByDef.set(t.badgeDefinitionId, arr);
  }

  return visible.map((r) => {
    const tiers = tiersByDef.get(r.badgeId) ?? [];
    const earned = tiers.find((t) => t.tierLevel === r.tierLevel);
    const value = Number(r.currentValue);
    const prog = computeBadgeProgress(
      tiers.map((t) => ({ tierLevel: t.tierLevel, threshold: Number(t.thresholdValue) })),
      r.tierLevel,
      value,
    );
    return {
      badgeId:       r.badgeId,
      key:           r.key,
      name:          r.name,
      icon:          r.icon,
      description:   r.description,
      tierLevel:     r.tierLevel,
      tierName:      earned?.name ?? "",
      tierColor:     earned?.color ?? "var(--badge-bronze)",
      tierIcon:      earned?.icon ?? null,
      currentValue:  value,
      awardedAt:     r.awardedAt.toISOString(),
      isHidden:      r.isHidden,
      unit:          r.autoMetric ? getBadgeMetricDef(r.autoMetric)?.unit ?? null : null,
      isMaxTier:     prog.isMaxTier,
      progressPct:   prog.progressPct,
      stars:         prog.stars,
      nextThreshold: prog.nextThreshold,
      remaining:     prog.remaining,
    };
  });
}

// ── Read: миний цол (нуусныг ч оруулна — тохиргоо хийхэд хэрэгтэй) ──

export async function getMyBadges(): Promise<ActionResult<MyBadgesData>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("badges");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const userId = session.user.id;

    const [badges, settingRow] = await Promise.all([
      buildBadgeItems(orgId, userId, { includeHidden: true }),
      db
        .select({
          featuredBadgeId: userBadgeSettings.featuredBadgeId,
          badgesVisible:   userBadgeSettings.badgesVisible,
        })
        .from(userBadgeSettings)
        .where(eq(userBadgeSettings.userId, userId))
        .limit(1),
    ]);

    const setting = settingRow[0];
    // ⚠️ Opt-in: мөр байхгүй бол default НУУГДСАН (false). Гэхдээ badges массив нь
    // энд БҮГД буцаж байгаа (includeHidden:true) — өөрийн цол өөртөө ҮРГЭЛЖ харагдана.
    return {
      ok: true,
      data: {
        badges,
        badgesVisible:   setting?.badgesVisible ?? false,
        featuredBadgeId: setting?.featuredBadgeId ?? null,
      },
    };
  } catch {
    return { ok: false, error: "Цол ачаалахад алдаа гарлаа." };
  }
}

// ── Read: бусад ажилтны цол (opt-out/нуусныг хүндэтгэнэ) ────────

export async function getUserBadges(userId: string): Promise<ActionResult<MyBadgeItem[]>> {
  try {
    await requireModule("badges");
    await requireSession();
    const orgId = await getSessionOrgId();

    // Opt-in: бусдад харуулахын тулд ЯВЦТАЙ идэвхжүүлсэн байх ёстой.
    // Мөр байхгүй (undefined) эсвэл false бол хоосон.
    const [setting] = await db
      .select({ badgesVisible: userBadgeSettings.badgesVisible })
      .from(userBadgeSettings)
      .where(and(eq(userBadgeSettings.organizationId, orgId), eq(userBadgeSettings.userId, userId)))
      .limit(1);
    if (!setting || setting.badgesVisible !== true) return { ok: true, data: [] };

    const badges = await buildBadgeItems(orgId, userId, { includeHidden: false });
    return { ok: true, data: badges };
  } catch {
    return { ok: false, error: "Цол ачаалахад алдаа гарлаа." };
  }
}

// ── Settings: upsert helper ────────────────────────────────────

async function upsertSetting(
  userId: string,
  orgId: string,
  patch: Partial<{ featuredBadgeId: string | null; badgesVisible: boolean }>,
): Promise<void> {
  await db
    .insert(userBadgeSettings)
    .values({
      userId,
      organizationId:  orgId,
      featuredBadgeId: patch.featuredBadgeId ?? null,
      badgesVisible:   patch.badgesVisible ?? false, // opt-in: default нуугдсан
    })
    .onConflictDoUpdate({
      target: userBadgeSettings.userId,
      set:    { ...patch, updatedAt: new Date() },
    });
}

// ── setFeaturedBadge ───────────────────────────────────────────

const featuredSchema = z.object({
  badgeId: z.string().uuid("Буруу цолны ID.").nullable(),
});

export async function setFeaturedBadge(badgeId: string | null): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("badges");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const userId = session.user.id;

    const parsed = featuredSchema.safeParse({ badgeId });
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл." };

    // null биш бол — ажилтанд байгаа, идэвхтэй, нуугаагүй цол мөн эсэхийг шалгах
    if (parsed.data.badgeId) {
      const [owned] = await db
        .select({ id: employeeBadges.id })
        .from(employeeBadges)
        .innerJoin(badgeDefinitions, eq(badgeDefinitions.id, employeeBadges.badgeDefinitionId))
        .where(and(
          eq(employeeBadges.userId, userId),
          eq(employeeBadges.badgeDefinitionId, parsed.data.badgeId),
          eq(employeeBadges.organizationId, orgId),
          eq(employeeBadges.isHidden, false),
          eq(badgeDefinitions.isActive, true),
        ))
        .limit(1);
      if (!owned) return { ok: false, error: "Энэ цол танд алга, эсвэл нуугдсан байна." };
    }

    await upsertSetting(userId, orgId, { featuredBadgeId: parsed.data.badgeId });
    revalidatePath("/my-profile");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Тохиргоо хадгалахад алдаа гарлаа." };
  }
}

// ── toggleBadgesVisible (opt-out) ──────────────────────────────

export async function toggleBadgesVisible(visible: boolean): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("badges");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const userId = session.user.id;

    if (typeof visible !== "boolean") return { ok: false, error: "Буруу өгөгдөл." };

    await upsertSetting(userId, orgId, { badgesVisible: visible });
    revalidatePath("/my-profile");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Тохиргоо хадгалахад алдаа гарлаа." };
  }
}

// ── setBadgeHidden (тодорхой цол нуух) ─────────────────────────

const hiddenSchema = z.object({
  badgeId: z.string().uuid("Буруу цолны ID."),
  hidden:  z.boolean(),
});

export async function setBadgeHidden(badgeId: string, hidden: boolean): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("badges");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const userId = session.user.id;

    const parsed = hiddenSchema.safeParse({ badgeId, hidden });
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл." };

    // CODE-003 (8.3): hide + clear "featured" together — never a hidden badge left featured.
    const found = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(employeeBadges)
        .set({ isHidden: parsed.data.hidden, updatedAt: new Date() })
        .where(and(
          eq(employeeBadges.userId, userId),
          eq(employeeBadges.badgeDefinitionId, parsed.data.badgeId),
          eq(employeeBadges.organizationId, orgId),
        ))
        .returning({ id: employeeBadges.id });
      if (!row) return false;

      // Хэрэв нуусан цол нь featured байсан бол featured-ийг цэвэрлэнэ
      if (parsed.data.hidden) {
        await tx
          .update(userBadgeSettings)
          .set({ featuredBadgeId: null, updatedAt: new Date() })
          .where(and(
            eq(userBadgeSettings.userId, userId),
            eq(userBadgeSettings.featuredBadgeId, parsed.data.badgeId),
          ));
      }
      return true;
    });
    if (!found) return { ok: false, error: "Цол олдсонгүй." };

    revalidatePath("/my-profile");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Тохиргоо хадгалахад алдаа гарлаа." };
  }
}
