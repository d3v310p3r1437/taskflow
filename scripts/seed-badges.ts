/**
 * Backfill: байгаа бүх org-д цолны тодорхойлолт + tier seed хийнэ (idempotent).
 * Usage:  npx tsx scripts/seed-badges.ts
 *
 * @ alias tsx-д шийдэгддэггүй тул relative import + өөрийн client (scripts/seed.ts-тэй ижил).
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { BADGE_SEED, TIER_COLOR, TIER_DECO_ICON } from "../src/lib/badges/seed-data";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

type DrizzleDb = typeof db;

/** Idempotent seed нэг org-д. seed.ts мөн эндээс дуудна. */
export async function seedBadgesRaw(database: DrizzleDb, orgId: string): Promise<void> {
  await database
    .insert(schema.badgeDefinitions)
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

  const defs = await database
    .select({ id: schema.badgeDefinitions.id, key: schema.badgeDefinitions.key })
    .from(schema.badgeDefinitions)
    .where(eq(schema.badgeDefinitions.organizationId, orgId));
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
    await database.insert(schema.badgeTiers).values(tierRows).onConflictDoNothing();
  }
}

async function main() {
  const orgs = await db
    .select({ id: schema.organizations.id, name: schema.organizations.name })
    .from(schema.organizations);

  for (const org of orgs) {
    await seedBadgesRaw(db, org.id);
    console.log(`   ✅ ${org.name}: цол seed хийгдлээ`);
  }

  console.log(`\n✅ ${orgs.length} байгууллагад цол seed дууслаа.`);
  await client.end();
}

// Direct-run (import хийхэд ажиллахгүй)
if (process.argv[1]?.includes("seed-badges")) {
  main().catch((err) => {
    console.error("Алдаа:", err);
    process.exit(1);
  });
}
