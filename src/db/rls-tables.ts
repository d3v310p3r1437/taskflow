/**
 * Single list of the tables under Postgres RLS (D-24 / D-39 / D-44), shared by
 * `tests/unit/rls-access.test.ts` (static: queried only via withOrg / dbSystem) and
 * `tests/integration/rls-db.test.ts` (DB: RLS enabled + forced, policies isolate orgs).
 *
 * `ts` = the Drizzle table export, `sql` = the table name. `enforced` = the DB policy is live
 * (SQL applied); a table may be listed (static check on) before its SQL is applied.
 */
export type RlsTable = {
  ts: string;
  sql: string;
  stage: 1 | 2;
  /** "org" = organization_id column; "via-users" = isolated through users (user_roles). */
  kind: "org" | "roles" | "via-users";
  enforced: boolean;
};

const stage1: RlsTable[] = [
  { ts: "userRoles", sql: "user_roles", stage: 1, kind: "via-users", enforced: true },
  { ts: "roles", sql: "roles", stage: 1, kind: "roles", enforced: true },
  { ts: "notifications", sql: "notifications", stage: 1, kind: "org", enforced: true },
  { ts: "auditLogs", sql: "audit_logs", stage: 1, kind: "org", enforced: true },
  { ts: "chatMessages", sql: "chat_messages", stage: 1, kind: "org", enforced: true },
  { ts: "letters", sql: "letters", stage: 1, kind: "org", enforced: true },
  { ts: "annualLeaveRequests", sql: "annual_leave_requests", stage: 1, kind: "org", enforced: true },
];

/** Stage 2 (8b, D-44 (б)): HR tables — phase8b-rls.sql. */
const stage2: RlsTable[] = (
  [
    ["employeeProfiles", "employee_profiles"],
    ["employeeEducation", "employee_education"],
    ["employeeTrainings", "employee_trainings"],
    ["employeeCompetencies", "employee_competencies"],
    ["employeeLanguages", "employee_languages"],
    ["employmentHistory", "employment_history"],
    ["employeeAppointments", "employee_appointments"],
    ["employeeLeaves", "employee_leaves"],
    ["employeeFamily", "employee_family"],
    ["employeeMilitary", "employee_military"],
    ["employeeAwards", "employee_awards"],
    ["employeeLegalRecords", "employee_legal_records"],
    ["employeeWorks", "employee_works"],
    ["employeeChildren", "employee_children"],
    ["employeeChangeRequests", "employee_change_requests"],
    ["employeeDisabilityRecords", "employee_disability_records"],
  ] as const
).map(([ts, sql]) => ({ ts, sql, stage: 2 as const, kind: "org" as const, enforced: true }));

/** 8b.4 (D-46): the uploads registry is born under RLS (`enforced` once phase8b-uploads.sql is applied). */
const uploadsTable: RlsTable = { ts: "uploads", sql: "uploads", stage: 2, kind: "org", enforced: false };

export const RLS_TABLES: readonly RlsTable[] = [...stage1, ...stage2, uploadsTable];

/**
 * 8b.3 (D-45): column grants of the app role on the Better-Auth tables
 * (migrations/phase8b-auth-grants.sql).
 */
export const AUTH_GRANTS = {
  enforced: true,
  /** columns the app role must NOT be able to read */
  secretColumns: [
    ["accounts", "password"], ["accounts", "access_token"], ["accounts", "refresh_token"], ["accounts", "id_token"],
    ["sessions", "token"],
    ["verifications", "value"], ["verifications", "identifier"],
  ] as const,
  /** privileges the app flows still need */
  required: [
    ["accounts", "INSERT"], ["sessions", "DELETE"],
  ] as const,
  requiredColumns: [
    ["accounts", "user_id", "SELECT"], ["accounts", "password", "UPDATE"], ["sessions", "user_id", "SELECT"], ["sessions", "id", "SELECT"],
  ] as const,
} as const;
