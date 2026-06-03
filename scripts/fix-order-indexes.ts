/**
 * One-time script: renumber order_index within each scope by created_at + name/title.
 * Run: npx tsx scripts/fix-order-indexes.ts
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client);

async function fixOrderIndexes() {
  console.log("order_index засаж байна...");

  await db.execute(sql`
    WITH ranked AS (
      SELECT id,
             (ROW_NUMBER() OVER (
               PARTITION BY organization_id, COALESCE(parent_id::text, '__root__')
               ORDER BY created_at, name
             ) - 1)::integer AS new_idx
      FROM org_units
    )
    UPDATE org_units
    SET order_index = ranked.new_idx
    FROM ranked
    WHERE org_units.id = ranked.id
  `);
  console.log("  org_units ✓");

  await db.execute(sql`
    WITH ranked AS (
      SELECT id,
             (ROW_NUMBER() OVER (
               PARTITION BY organization_id
               ORDER BY created_at, name
             ) - 1)::integer AS new_idx
      FROM unit_types
    )
    UPDATE unit_types
    SET order_index = ranked.new_idx
    FROM ranked
    WHERE unit_types.id = ranked.id
  `);
  console.log("  unit_types ✓");

  await db.execute(sql`
    WITH ranked AS (
      SELECT id,
             (ROW_NUMBER() OVER (
               PARTITION BY plan_id, COALESCE(parent_id::text, '__root__')
               ORDER BY created_at, title
             ) - 1)::integer AS new_idx
      FROM plan_items
    )
    UPDATE plan_items
    SET order_index = ranked.new_idx
    FROM ranked
    WHERE plan_items.id = ranked.id
  `);
  console.log("  plan_items ✓");

  console.log("Дууслаа.");
  await client.end();
}

fixOrderIndexes().catch((err) => {
  console.error(err);
  process.exit(1);
});
