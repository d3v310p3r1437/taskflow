import { db } from "@/db";
import { sql } from "drizzle-orm";

async function main() {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS employee_children (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      employee_id UUID NOT NULL REFERENCES employee_profiles(id) ON DELETE CASCADE,
      organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      last_name VARCHAR(100) NOT NULL,
      first_name VARCHAR(100) NOT NULL,
      registration_no VARCHAR(10),
      birth_date DATE,
      gender VARCHAR(10),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  console.log("employee_children table created (or already exists).");
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
