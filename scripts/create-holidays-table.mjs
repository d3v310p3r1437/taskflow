import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL || "postgresql://taskflow:taskflow_password@localhost:5432/taskflow", {
  max: 1,
  connect_timeout: 10,
  idle_timeout: 5,
});

try {
  await sql`
    CREATE TABLE IF NOT EXISTS public_holidays (
      id              uuid          NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
      organization_id uuid          NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      holiday_date    date          NOT NULL,
      name            varchar(200)  NOT NULL,
      created_by      uuid          REFERENCES users(id) ON DELETE SET NULL,
      created_at      timestamptz   NOT NULL DEFAULT now(),
      CONSTRAINT public_holidays_org_date_unique UNIQUE (organization_id, holiday_date)
    )
  `;
  console.log("SUCCESS: public_holidays table created (or already exists).");
} catch (e) {
  console.error("Error:", e.message);
  process.exit(1);
} finally {
  await sql.end();
}
