import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

const PROFILE_ID = "ec7cb48b-220f-4c32-bd67-eed7c23dc6af";

async function check() {
  const c = async (label: string, rows: Array<{ id: string; orgId: string | null }>) => {
    if (rows.length === 0) console.log(`  ${label}: (empty)`);
    else rows.forEach(r => console.log(`  ${label}: id=${r.id} orgId=${r.orgId}`));
  };

  await c("employee_education", await db.select({ id: schema.employeeEducation.id, orgId: schema.employeeEducation.organizationId }).from(schema.employeeEducation).where(eq(schema.employeeEducation.employeeId, PROFILE_ID)));
  await c("employee_trainings", await db.select({ id: schema.employeeTrainings.id, orgId: schema.employeeTrainings.organizationId }).from(schema.employeeTrainings).where(eq(schema.employeeTrainings.employeeId, PROFILE_ID)));
  await c("employee_competencies", await db.select({ id: schema.employeeCompetencies.id, orgId: schema.employeeCompetencies.organizationId }).from(schema.employeeCompetencies).where(eq(schema.employeeCompetencies.employeeId, PROFILE_ID)));
  await c("employee_languages", await db.select({ id: schema.employeeLanguages.id, orgId: schema.employeeLanguages.organizationId }).from(schema.employeeLanguages).where(eq(schema.employeeLanguages.employeeId, PROFILE_ID)));
  await c("employment_history", await db.select({ id: schema.employmentHistory.id, orgId: schema.employmentHistory.organizationId }).from(schema.employmentHistory).where(eq(schema.employmentHistory.employeeId, PROFILE_ID)));
  await c("employee_appointments", await db.select({ id: schema.employeeAppointments.id, orgId: schema.employeeAppointments.organizationId }).from(schema.employeeAppointments).where(eq(schema.employeeAppointments.employeeId, PROFILE_ID)));
  await c("employee_family", await db.select({ id: schema.employeeFamily.id, orgId: schema.employeeFamily.organizationId }).from(schema.employeeFamily).where(eq(schema.employeeFamily.employeeId, PROFILE_ID)));
  await c("employee_military", await db.select({ id: schema.employeeMilitary.id, orgId: schema.employeeMilitary.organizationId }).from(schema.employeeMilitary).where(eq(schema.employeeMilitary.employeeId, PROFILE_ID)));
  await c("employee_awards", await db.select({ id: schema.employeeAwards.id, orgId: schema.employeeAwards.organizationId }).from(schema.employeeAwards).where(eq(schema.employeeAwards.employeeId, PROFILE_ID)));
  await c("employee_legal_records", await db.select({ id: schema.employeeLegalRecords.id, orgId: schema.employeeLegalRecords.organizationId }).from(schema.employeeLegalRecords).where(eq(schema.employeeLegalRecords.employeeId, PROFILE_ID)));
  await c("employee_works", await db.select({ id: schema.employeeWorks.id, orgId: schema.employeeWorks.organizationId }).from(schema.employeeWorks).where(eq(schema.employeeWorks.employeeId, PROFILE_ID)));

  await client.end();
}
check().catch(e => { console.error(e); process.exit(1); });
