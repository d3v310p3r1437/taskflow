/**
 * Backfill: цолны ЦӨМ icon-ыг эможи → lucide нэр болгож, tier ЧИМЭГЛЭЛ icon-ыг тавина.
 *
 * ⚠️ ЗӨВХӨН ICON шинэчилнэ. НЭР/БОСГО/бусад талбар ХӨНДӨХГҮЙ.
 * ⚠️ Цөм icon-ыг зөвхөн одоогийн утга нь ХУУЧИН seed эможитой ТЭНЦҮҮ үед л
 *    шинэчилнэ — админ өөрчилсөн эможийг хадгална.
 * Tier чимэглэлийг зөвхөн icon IS NULL үед л тавина (шинэ багана тул анх бүх NULL).
 *
 * Idempotent — дахин ажиллуулбал хор хөнөөлгүй (нөхцөл давхар хамгаална).
 * db:push-ийн ДАРАА ажиллуулна.  Usage:  npx tsx scripts/backfill-badge-icons.ts (--org=<uuid> | --all-orgs)
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { and, eq, isNull } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { BADGE_SEED, TIER_DECO_ICON } from "../src/lib/badges/seed-data";
import { orgScopeFromArgs } from "./lib/org-scope";

const { orgId } = orgScopeFromArgs(process.argv.slice(2), "npx tsx scripts/backfill-badge-icons.ts");

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

// Хуучин seed эможи (key → эможи). Зөвхөн эдгээртэй тэнцүү icon-ыг шинэчилнэ.
const OLD_EMOJI: Record<string, string> = {
  tenure: "🌳", position_tenure: "🎖️", quiz_master: "📚", briefing: "🛡️",
  kudos_received: "⭐", kudos_given: "💚", service: "🤝", engagement: "📣",
  year_best: "🏆", new_member: "🌟",
};

async function main() {
  // 1. Цөм icon: эможи → lucide нэр (зөвхөн хуучин эможи хэвээр байгаа мөрд)
  let coreUpdated = 0;
  for (const b of BADGE_SEED) {
    const oldEmoji = OLD_EMOJI[b.key];
    if (!oldEmoji) continue;
    const rows = await db
      .update(schema.badgeDefinitions)
      .set({ icon: b.icon, updatedAt: new Date() })
      .where(and(
        eq(schema.badgeDefinitions.key, b.key),
        eq(schema.badgeDefinitions.icon, oldEmoji),
        orgId ? eq(schema.badgeDefinitions.organizationId, orgId) : undefined,
      ))
      .returning({ id: schema.badgeDefinitions.id });
    coreUpdated += rows.length;
  }
  console.log(`✅ Цөм icon: ${coreUpdated} цол эможи → lucide.`);

  // 2. Tier чимэглэл: icon IS NULL үед tier_level-ээр тавина
  let decoUpdated = 0;
  for (const level of [2, 3, 4]) {
    const deco = TIER_DECO_ICON[level];
    if (!deco) continue;
    const rows = await db
      .update(schema.badgeTiers)
      .set({ icon: deco, updatedAt: new Date() })
      .where(and(
        eq(schema.badgeTiers.tierLevel, level),
        isNull(schema.badgeTiers.icon),
        orgId ? eq(schema.badgeTiers.organizationId, orgId) : undefined,
      ))
      .returning({ id: schema.badgeTiers.id });
    decoUpdated += rows.length;
  }
  console.log(`✅ Tier чимэглэл: ${decoUpdated} tier icon тавигдлаа.`);

  await client.end();
}

main().catch((err) => {
  console.error("Алдаа:", err);
  process.exit(1);
});
