/**
 * Цолны seed (app context). Org үүсэхэд (organizations.ts) дуудна.
 * Өгөгдөл нь ./seed-data (script-ууд мөн тэндээс уншина).
 */
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { badgeDefinitions, badgeTiers } from "@/db/schema";
import { BADGE_SEED, TIER_COLOR, TIER_DECO_ICON } from "./seed-data";

type DB = PostgresJsDatabase<typeof schema> | Parameters<Parameters<PostgresJsDatabase<typeof schema>["transaction"]>[0]>[0];

/** Idempotent — org-д цолны тодорхойлолт + tier-үүдийг нэмнэ (байгааг устгах/дарахгүй). */
export async function seedBadgesForOrg(db: DB, orgId: string): Promise<void> {
  await db
    .insert(badgeDefinitions)
    .values(
      BADGE_SEED.map((b, idx) => ({
        organizationId: orgId,
        key:            b.key,
        name:           b.name,
        description:    b.description,
        icon:           b.icon,
        metricSource:   b.metricSource,
        autoMetric:     b.autoMetric,
        sortOrder:      idx,
      })),
    )
    .onConflictDoNothing();

  const defs = await db
    .select({ id: badgeDefinitions.id, key: badgeDefinitions.key })
    .from(badgeDefinitions)
    .where(eq(badgeDefinitions.organizationId, orgId));
  const idByKey = new Map(defs.map((d) => [d.key, d.id]));

  const tierRows = BADGE_SEED.flatMap((b) => {
    const defId = idByKey.get(b.key);
    if (!defId) return [];
    return b.tiers.map((t) => ({
      badgeDefinitionId: defId,
      organizationId:    orgId,
      tierLevel:         t.level,
      name:              t.name,
      color:             t.color ?? TIER_COLOR[t.level] ?? "var(--badge-bronze)",
      icon:              t.icon ?? TIER_DECO_ICON[t.level] ?? null,
      thresholdValue:    String(t.threshold),
    }));
  });
  if (tierRows.length > 0) {
    await db.insert(badgeTiers).values(tierRows).onConflictDoNothing();
  }
}
