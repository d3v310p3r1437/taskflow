/**
 * Server-only цолны тооцоолох engine (batch).
 *
 * Зарчим: tier БУУРАХГҮЙ (авсан tier үүрд үлдэнэ), идэвхгүй цол шинээр олгохгүй,
 * fail-safe (метрик null → олгохгүй), badge_history-д tier бүрийг нэг удаа тэмдэглэнэ.
 */
import { db } from "@/db";
import { and, eq, inArray } from "drizzle-orm";
import {
  badgeDefinitions, badgeTiers, employeeBadges, badgeHistory,
} from "@/db/schema/badges";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { buildUsersMetricResolver } from "./metrics";
import { isBadgeAutoMetric, type BadgeAutoMetric } from "./metric-defs";

type TierRow = { tierLevel: number; threshold: number };

/** Тухайн утганд тохирох хамгийн өндөр tier (тохирохгүй бол 0). tiers нь level өсөхөөр. */
function resolveTier(tiers: TierRow[], value: number): number {
  let earned = 0;
  for (const t of tiers) {
    if (value >= t.threshold) earned = t.tierLevel;
  }
  return earned;
}

/**
 * Заасан хэрэглэгчдийн авто цолыг тооцож employee_badges/badge_history-г шинэчилнэ.
 * Query тоо: defs(1) + tiers(1) + profiles(1) + metric эх сурвалж(≤8) + existing(1),
 * хэрэглэгчийн тооноос ХАМААРАХГҮЙ.
 */
export async function computeBadgesForUsers(orgId: string, userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;

  // 1. Идэвхтэй авто тодорхойлолт (manual нь гараар олгогдоно — энд алгасна)
  const defs = await db
    .select()
    .from(badgeDefinitions)
    .where(and(eq(badgeDefinitions.organizationId, orgId), eq(badgeDefinitions.isActive, true)));
  const autoDefs = defs.filter((d) => d.metricSource === "auto" && d.autoMetric && isBadgeAutoMetric(d.autoMetric));
  if (autoDefs.length === 0) return;

  // 2. Tier-үүд (def бүрд level өсөхөөр)
  const tierRows = await db
    .select({
      badgeDefinitionId: badgeTiers.badgeDefinitionId,
      tierLevel:         badgeTiers.tierLevel,
      thresholdValue:    badgeTiers.thresholdValue,
    })
    .from(badgeTiers)
    .where(eq(badgeTiers.organizationId, orgId));
  const tiersByDef = new Map<string, TierRow[]>();
  for (const r of tierRows) {
    const arr = tiersByDef.get(r.badgeDefinitionId) ?? [];
    arr.push({ tierLevel: r.tierLevel, threshold: Number(r.thresholdValue) });
    tiersByDef.set(r.badgeDefinitionId, arr);
  }
  for (const arr of tiersByDef.values()) arr.sort((a, b) => a.tierLevel - b.tierLevel);

  // 3. employeeId (tenure/position метрикт хэрэгтэй) — batch, first-wins
  const profileRows = await db
    .select({ userId: employeeProfiles.userId, employeeId: employeeProfiles.id })
    .from(employeeProfiles)
    .where(and(eq(employeeProfiles.organizationId, orgId), inArray(employeeProfiles.userId, userIds)));
  const employeeIdByUser = new Map<string, string | null>();
  for (const r of profileRows) {
    if (!employeeIdByUser.has(r.userId)) employeeIdByUser.set(r.userId, r.employeeId ?? null);
  }

  // 4. Хэрэгтэй метрик → batch resolver
  const needed = new Set<BadgeAutoMetric>();
  for (const d of autoDefs) needed.add(d.autoMetric as BadgeAutoMetric);
  const resolve = await buildUsersMetricResolver({ orgId, userIds, employeeIdByUser }, needed);

  // 5. Одоо байгаа цол (буурахгүй логикт хэрэгтэй)
  const existingRows = await db
    .select({
      id:                employeeBadges.id,
      userId:            employeeBadges.userId,
      badgeDefinitionId: employeeBadges.badgeDefinitionId,
      tierLevel:         employeeBadges.tierLevel,
      currentValue:      employeeBadges.currentValue,
    })
    .from(employeeBadges)
    .where(and(eq(employeeBadges.organizationId, orgId), inArray(employeeBadges.userId, userIds)));
  const existingMap = new Map<string, { id: string; tierLevel: number; currentValue: number }>();
  for (const r of existingRows) {
    existingMap.set(`${r.userId}|${r.badgeDefinitionId}`, {
      id: r.id, tierLevel: r.tierLevel, currentValue: Number(r.currentValue),
    });
  }

  // 6. Operations цуглуулах
  const newBadges: (typeof employeeBadges.$inferInsert)[] = [];
  const updates: { id: string; tierLevel: number; currentValue: string }[] = [];
  const historyInserts: (typeof badgeHistory.$inferInsert)[] = [];

  const addHistory = (userId: string, defId: string, fromTier: number, toTier: number) => {
    for (let lvl = fromTier + 1; lvl <= toTier; lvl++) {
      historyInserts.push({ organizationId: orgId, userId, badgeDefinitionId: defId, tierLevel: lvl });
    }
  };

  for (const uid of userIds) {
    for (const def of autoDefs) {
      const tiers = tiersByDef.get(def.id);
      if (!tiers || tiers.length === 0) continue;

      const value = resolve(uid, def.autoMetric as string);
      if (value == null) continue; // fail-safe: метрик байхгүй → олгохгүй, байгааг хөндөхгүй

      const newTier = resolveTier(tiers, value);
      const key = `${uid}|${def.id}`;
      const existing = existingMap.get(key);

      if (!existing) {
        if (newTier === 0) continue; // хараахан эхний tier хүрээгүй
        newBadges.push({
          organizationId: orgId, userId: uid, badgeDefinitionId: def.id,
          tierLevel: newTier, currentValue: String(value),
        });
        addHistory(uid, def.id, 0, newTier);
      } else {
        const finalTier = Math.max(existing.tierLevel, newTier); // буурахгүй
        const changed = finalTier !== existing.tierLevel || value !== existing.currentValue;
        if (changed) {
          updates.push({ id: existing.id, tierLevel: finalTier, currentValue: String(value) });
        }
        if (newTier > existing.tierLevel) addHistory(uid, def.id, existing.tierLevel, newTier);
      }
    }
  }

  if (newBadges.length === 0 && updates.length === 0 && historyInserts.length === 0) return;

  // 7. Бичих (transaction)
  await db.transaction(async (tx) => {
    if (newBadges.length > 0) {
      await tx.insert(employeeBadges).values(newBadges).onConflictDoNothing();
    }
    for (const u of updates) {
      await tx
        .update(employeeBadges)
        .set({ tierLevel: u.tierLevel, currentValue: u.currentValue, updatedAt: new Date() })
        .where(eq(employeeBadges.id, u.id));
    }
    if (historyInserts.length > 0) {
      await tx.insert(badgeHistory).values(historyInserts).onConflictDoNothing();
    }
  });
}
