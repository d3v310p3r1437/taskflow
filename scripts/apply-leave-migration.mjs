import postgres from "postgres";
import * as dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, "../.env") });

const sql = postgres(process.env.DATABASE_URL, { connect_timeout: 10, max: 1 });

const migrations = [
  // 1. Add termination_type column to employment_history
  `ALTER TABLE employment_history ADD COLUMN IF NOT EXISTS termination_type varchar(20);`,

  // 2. Create employee_leaves table
  `CREATE TABLE IF NOT EXISTS employee_leaves (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    profile_id uuid NOT NULL REFERENCES employee_profiles(id) ON DELETE CASCADE,
    appointment_id uuid REFERENCES employee_appointments(id) ON DELETE SET NULL,
    leave_type varchar(30) NOT NULL,
    start_date date NOT NULL,
    expected_end_date date,
    actual_end_date date,
    order_no varchar(100),
    order_date date,
    order_file_url text,
    reason text,
    status varchar(20) NOT NULL DEFAULT 'active',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );`,
];

try {
  for (const migration of migrations) {
    console.log("Running:", migration.slice(0, 60) + "...");
    await sql.unsafe(migration);
    console.log("  OK");
  }
  console.log("\nAll migrations applied successfully.");
} catch (err) {
  console.error("Migration failed:", err.message);
  process.exit(1);
} finally {
  await sql.end();
}
