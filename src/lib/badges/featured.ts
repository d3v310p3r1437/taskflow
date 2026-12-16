/**
 * Server-only: ажилтны аватар хүрээнд харуулах "featured" tier өнгийг BATCH олох.
 *
 * ⚠️ ГҮЙЦЭТГЭЛ: query тоо хэрэглэгчийн тооноос ХАМААРАХГҮЙ (settings 1 + badges 1).
 * Жагсаалт/feed/chat нэг удаа дуудаад props-оор дамжуулна — мөр бүрд query гарахгүй.
 *
 * Дүрэм (OPT-IN — идэвхжүүлээгүй бол хүрээгүй):
 *  - тохиргооны мөр байхгүй ЭСВЭЛ badges_visible!==true → хүрээгүй.
 *  - featured_badge заасан + идэвхтэй + нуугаагүй → тэр цолны tier өнгө.
 *  - эс бөгөөс                       → хамгийн өндөр tier-тэй (нуугаагүй, идэвхтэй) цол.
 */
import { db } from "@/db";
import { and, eq, inArray } from "drizzle-orm";
import {
  badgeDefinitions, badgeTiers, employeeBadges, userBadgeSettings,
} from "@/db/schema/badges";
import { getOrgModules } from "@/lib/modules/state";

export type FeaturedTier = {
  badgeId:   string;
  tierLevel: number;
  tierName:  string;
  color:     string; // CSS var token (inline hex БИШ)
  icon:      string | null;
};

export async function resolveFeaturedTiers(
  orgId: string,
  userIds: string[],
): Promise<Map<string, FeaturedTier>> {
  const result = new Map<string, FeaturedTier>();
  const ids = [...new Set(userIds)].filter(Boolean);
  if (ids.length === 0) return result;
  // RM-23: badges модуль унтраалттай бол аватарын tier хүрээ хаана ч харагдахгүй (нэг эх сурвалж).
  if (!(await getOrgModules(orgId)).has("badges")) return result;

  const [settingsRows, badgeRows] = await Promise.all([
    db
      .select({
        userId:          userBadgeSettings.userId,
        featuredBadgeId: userBadgeSettings.featuredBadgeId,
        badgesVisible:   userBadgeSettings.badgesVisible,
      })
      .from(userBadgeSettings)
      .where(and(eq(userBadgeSettings.organizationId, orgId), inArray(userBadgeSettings.userId, ids))),
    db
      .select({
        userId:    employeeBadges.userId,
        badgeId:   employeeBadges.badgeDefinitionId,
        tierLevel: employeeBadges.tierLevel,
        sortOrder: badgeDefinitions.sortOrder,
        icon:      badgeDefinitions.icon,
        tierName:  badgeTiers.name,
        color:     badgeTiers.color,
      })
      .from(employeeBadges)
      .innerJoin(badgeDefinitions, eq(badgeDefinitions.id, employeeBadges.badgeDefinitionId))
      .innerJoin(
        badgeTiers,
        and(
          eq(badgeTiers.badgeDefinitionId, employeeBadges.badgeDefinitionId),
          eq(badgeTiers.tierLevel, employeeBadges.tierLevel),
        ),
      )
      .where(and(
        eq(employeeBadges.organizationId, orgId),
        inArray(employeeBadges.userId, ids),
        eq(employeeBadges.isHidden, false),
        eq(badgeDefinitions.isActive, true),
      )),
  ]);

  const settingsByUser = new Map(settingsRows.map((s) => [s.userId, s]));

  type Row = (typeof badgeRows)[number];
  const byUser = new Map<string, Row[]>();
  for (const r of badgeRows) {
    const arr = byUser.get(r.userId) ?? [];
    arr.push(r);
    byUser.set(r.userId, arr);
  }

  for (const uid of ids) {
    const setting = settingsByUser.get(uid);
    if (!setting || setting.badgesVisible !== true) continue; // opt-in — идэвхжүүлээгүй

    const candidates = byUser.get(uid);
    if (!candidates || candidates.length === 0) continue;

    // featured заасан + нуугаагүй/идэвхтэй жагсаалтад байгаа бол түүнийг
    let chosen: Row | undefined;
    if (setting?.featuredBadgeId) {
      chosen = candidates.find((c) => c.badgeId === setting.featuredBadgeId);
    }
    // fallback: хамгийн өндөр tier (адил бол sortOrder багатай)
    if (!chosen) {
      chosen = [...candidates].sort(
        (a, b) => b.tierLevel - a.tierLevel || a.sortOrder - b.sortOrder,
      )[0];
    }

    result.set(uid, {
      badgeId:   chosen.badgeId,
      tierLevel: chosen.tierLevel,
      tierName:  chosen.tierName,
      color:     chosen.color,
      icon:      chosen.icon,
    });
  }

  return result;
}
