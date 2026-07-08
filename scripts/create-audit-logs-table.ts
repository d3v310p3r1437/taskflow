import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client);

async function main() {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      actor_user_id   UUID REFERENCES users(id) ON DELETE SET NULL,
      actor_name      VARCHAR(255),
      action          VARCHAR(100) NOT NULL,
      target_type     VARCHAR(100),
      target_id       TEXT,
      target_label    TEXT,
      summary         TEXT,
      metadata        JSONB,
      result          VARCHAR(20) NOT NULL DEFAULT 'success',
      ip_address      TEXT,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS audit_logs_org_created_idx
    ON audit_logs (organization_id, created_at);
  `);

  console.log("✅ audit_logs хүснэгт үүслээ (эсвэл аль хэдийн байсан).");
  await client.end();
}

main().catch((err) => {
  console.error("Алдаа:", err);
  process.exit(1);
});
