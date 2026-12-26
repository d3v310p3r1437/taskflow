/**
 * RLS stage 1 setup for dev/CI (D-24): creates the NOBYPASSRLS app role `taskflow_app` with its
 * grants and applies docs/improvement/migrations/phase3-rls.sql + phase8b-{rls,auth-grants,uploads}.sql + rm07-batch{1,2,3a,3b}-rls.sql + rm04-delegations.sql + rm10-wordsearch-collect.sql + rm01a-plans.sql + rm01b-evaluation-config.sql. Idempotent.
 * Usage: APP_DB_PASSWORD=<pw> npx tsx scripts/rls-setup.ts   (DATABASE_URL = owner connection)
 * Refuses the production DB — production applies the SQL by hand during deployment.
 */
import "dotenv/config";
import fs from "node:fs";
import postgres from "postgres";

const url = new URL(process.env.DATABASE_URL!);
if ((url.port || "5432") === "5432" || url.pathname === "/taskflow") {
  console.error("refusing: production DB");
  process.exit(1);
}
const password = process.env.APP_DB_PASSWORD;
if (!password || !/^[A-Za-z0-9_-]{16,}$/.test(password)) {
  console.error("APP_DB_PASSWORD (16+ chars, [A-Za-z0-9_-]) is required");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
const db = url.pathname.slice(1);
const owner = decodeURIComponent(url.username);

async function main() {
  await sql.unsafe(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'taskflow_app') THEN CREATE ROLE taskflow_app LOGIN NOBYPASSRLS; END IF; END $$;`);
  await sql.unsafe(`ALTER ROLE taskflow_app WITH LOGIN NOBYPASSRLS PASSWORD '${password}'`);
  await sql.unsafe(`GRANT CONNECT ON DATABASE "${db}" TO taskflow_app`);
  await sql.unsafe(`GRANT USAGE ON SCHEMA public TO taskflow_app`);
  await sql.unsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO taskflow_app`);
  await sql.unsafe(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO taskflow_app`);
  await sql.unsafe(`ALTER DEFAULT PRIVILEGES FOR ROLE "${owner}" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO taskflow_app`);
  await sql.unsafe(`ALTER DEFAULT PRIVILEGES FOR ROLE "${owner}" IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO taskflow_app`);
  // stage 1 (3.7) + stage 2 HR tables (8b, D-44 (б)) + auth column grants (8b.3, D-45)
  for (const file of ["phase3-rls.sql", "phase8b-rls.sql", "phase8b-auth-grants.sql", "phase8b-uploads.sql", "rm07-batch1-rls.sql", "rm07-batch2-rls.sql", "rm07-batch3a-rls.sql", "rm07-batch3b-rls.sql", "rm04-delegations.sql", "rm10-wordsearch-collect.sql", "rm01a-plans.sql", "rm01b-evaluation-config.sql", "rm23-organization-modules.sql", "mp01-attendance.sql", "mp17-trips.sql", "mp18-policies.sql", "mp19-petitions.sql", "mp22a-safety.sql", "mp22b-inspections.sql", "pwa-push.sql"]) {
    await sql.unsafe(fs.readFileSync(`docs/improvement/migrations/${file}`, "utf8"));
  }
  console.log("RLS ready (taskflow_app + stage 1/2/3 policies)");
}

main().finally(() => sql.end());
