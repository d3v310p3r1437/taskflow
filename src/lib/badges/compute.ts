/**
 * Server-only цолны тооцоолох engine (batch).
 *
 * Зарчим: tier БУУРАХГҮЙ (авсан tier үүрд үлдэнэ), идэвхгүй цол шинээр олгохгүй,
 * fail-safe (метрик null → олгохгүй), badge_history-д tier бүрийг нэг удаа тэмдэглэнэ.
 */
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  badgeDefinitions, badgeTiers, employeeBadges, badgeHistory,
} from "@/db/schema/badges";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { buildUsersMetricResolver } from "./metrics";
import { badgeMetricEnabled, isBadgeAutoMetric, type BadgeAutoMetric } from "./metric-defs";
import { getOrgModulesSystem } from "@/lib/modules/state-system";

import { decideBadge, type TierRow } from "./tier-decision";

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
  // RM-23: эх модуль нь унтраалттай метрикийг огт тооцохгүй → тухайн цолны tier хөлдөнө.
  // dbSystem уншилт: after()/action хоёр контекстоос дуудагддаг (request-гүй ч ажиллана).
  const enabled = await getOrgModulesSystem(orgId);
  const autoDefs = defs.filter((d) =>
    d.metricSource === "auto" && d.autoMetric && isBadgeAutoMetric(d.autoMetric) && badgeMetricEnabled(d.autoMetric, enabled));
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
  const profileRows = await withOrg(orgId, (tx) => tx
    .select({ userId: employeeProfiles.userId, employeeId: employeeProfiles.id })
    .from(employeeProfiles)
    .where(and(eq(employeeProfiles.organizationId, orgId), inArray(employeeProfiles.userId, userIds))));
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

      const key = `${uid}|${def.id}`;
      const existing = existingMap.get(key);
      const decision = decideBadge(tiers, value, existing);

      if (decision.kind === "skip") continue;
      if (decision.kind === "new") {
        newBadges.push({
          organizationId: orgId, userId: uid, badgeDefinitionId: def.id,
          tierLevel: decision.tier, currentValue: String(value),
        });
        addHistory(uid, def.id, decision.historyFrom, decision.historyTo);
      } else if (existing) {
        if (decision.changed) {
          updates.push({ id: existing.id, tierLevel: decision.finalTier, currentValue: String(value) });
        }
        if (decision.historyFrom != null && decision.historyTo != null) {
          addHistory(uid, def.id, decision.historyFrom, decision.historyTo);
        }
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
        // BADGE-004 / Q-18: a concurrent run that already raised the tier is never lowered
        .set({ tierLevel: sql`GREATEST(${employeeBadges.tierLevel}, ${u.tierLevel})`, currentValue: u.currentValue, updatedAt: new Date() })
        .where(eq(employeeBadges.id, u.id));
    }
    if (historyInserts.length > 0) {
      await tx.insert(badgeHistory).values(historyInserts).onConflictDoNothing();
    }
  });
}
