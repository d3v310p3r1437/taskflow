/**
 * fix-chuka.ts
 *
 * Fixes b.chuka@gmail.com whose employee_profiles + HR child records were saved
 * with TaskFlow Demo's org_id instead of Автотээврийн үндэсний төв ТӨҮГ.
 *
 * Also creates org-admin role for Автотээврийн org and reassigns the user to it.
 *
 * Safe to run multiple times (idempotent).
 * All mutations run inside a single transaction — any failure rolls back everything.
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { and, eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { ORG_ADMIN_PERMISSION_KEYS } from "../src/lib/default-roles";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

const USER_ID     = "cc9f6c41-788e-4136-bfea-6d938d1905e6";
const PROFILE_ID  = "ec7cb48b-220f-4c32-bd67-eed7c23dc6af";
const WRONG_ORG   = "7076e5e7-28b6-4676-a8fb-5b402259fef8"; // TaskFlow Demo
const CORRECT_ORG = "92562675-dbc7-4b08-b342-11757953c0fd"; // Автотээврийн үндэсний төв

async function main() {
  console.log("🔧 b.chuka өгөгдөл засварлаж байна...\n");

  await db.transaction(async (tx) => {
    // ── 1. Verify starting state ───────────────────────────────
    const [prof] = await tx.select({ orgId: schema.employeeProfiles.organizationId })
      .from(schema.employeeProfiles)
      .where(eq(schema.employeeProfiles.id, PROFILE_ID))
      .limit(1);

    if (!prof) throw new Error("employee_profiles мөр олдсонгүй.");
    if (prof.orgId === CORRECT_ORG) {
      console.log("ℹ️  employee_profiles аль хэдийн зөв org дээр байна — засвар шаардлагагүй.");
      // Still continue to ensure role is correct
    }

    // ── 2. Fix employee_profiles ───────────────────────────────
    const ep = await tx.update(schema.employeeProfiles)
      .set({ organizationId: CORRECT_ORG })
      .where(and(eq(schema.employeeProfiles.id, PROFILE_ID), eq(schema.employeeProfiles.organizationId, WRONG_ORG)))
      .returning({ id: schema.employeeProfiles.id });
    console.log(`  employee_profiles     : ${ep.length} мөр засагдлаа`);

    // ── 3. Fix HR child tables ─────────────────────────────────
    const competencies = await tx.update(schema.employeeCompetencies)
      .set({ organizationId: CORRECT_ORG })
      .where(and(eq(schema.employeeCompetencies.employeeId, PROFILE_ID), eq(schema.employeeCompetencies.organizationId, WRONG_ORG)))
      .returning({ id: schema.employeeCompetencies.id });
    console.log(`  employee_competencies : ${competencies.length} мөр засагдлаа`);

    const languages = await tx.update(schema.employeeLanguages)
      .set({ organizationId: CORRECT_ORG })
      .where(and(eq(schema.employeeLanguages.employeeId, PROFILE_ID), eq(schema.employeeLanguages.organizationId, WRONG_ORG)))
      .returning({ id: schema.employeeLanguages.id });
    console.log(`  employee_languages    : ${languages.length} мөр засагдлаа`);

    const appointments = await tx.update(schema.employeeAppointments)
      .set({ organizationId: CORRECT_ORG })
      .where(and(eq(schema.employeeAppointments.employeeId, PROFILE_ID), eq(schema.employeeAppointments.organizationId, WRONG_ORG)))
      .returning({ id: schema.employeeAppointments.id });
    console.log(`  employee_appointments : ${appointments.length} мөр засагдлаа`);

    const family = await tx.update(schema.employeeFamily)
      .set({ organizationId: CORRECT_ORG })
      .where(and(eq(schema.employeeFamily.employeeId, PROFILE_ID), eq(schema.employeeFamily.organizationId, WRONG_ORG)))
      .returning({ id: schema.employeeFamily.id });
    console.log(`  employee_family       : ${family.length} мөр засагдлаа`);

    // ── 4. Ensure org-admin role exists for CORRECT_ORG ───────
    const allPerms = await tx.select().from(schema.permissions);
    const permMap = Object.fromEntries(allPerms.map((p) => [p.key, p.id]));

    let [orgAdminRole] = await tx
      .select({ id: schema.roles.id })
      .from(schema.roles)
      .where(and(eq(schema.roles.name, "org-admin"), eq(schema.roles.organizationId, CORRECT_ORG)))
      .limit(1);

    if (!orgAdminRole) {
      [orgAdminRole] = await tx
        .insert(schema.roles)
        .values({ organizationId: CORRECT_ORG, name: "org-admin", description: "Байгууллагын администратор", isSystem: false })
        .returning({ id: schema.roles.id });
      console.log("  org-admin роль       : Автотээврийн-д шинэ үүслээ");
    } else {
      console.log("  org-admin роль       : аль хэдийн байна");
    }

    // Ensure org-admin has all required permissions
    const existingPerms = await tx.select({ permissionId: schema.rolePermissions.permissionId })
      .from(schema.rolePermissions)
      .where(eq(schema.rolePermissions.roleId, orgAdminRole.id));
    const existingSet = new Set(existingPerms.map((r) => r.permissionId));
    const missingPerms = ORG_ADMIN_PERMISSION_KEYS
      .map((k) => permMap[k])
      .filter((id): id is string => !!id && !existingSet.has(id));
    if (missingPerms.length > 0) {
      await tx.insert(schema.rolePermissions).values(missingPerms.map((permissionId) => ({ roleId: orgAdminRole.id, permissionId })));
      console.log(`  org-admin эрх        : +${missingPerms.length} эрх нэмэгдлээ`);
    }

    // ── 5. Ensure HR role exists for CORRECT_ORG ──────────────
    let [hrRole] = await tx
      .select({ id: schema.roles.id })
      .from(schema.roles)
      .where(and(eq(schema.roles.name, "Хүний нөөцийн ажилтан"), eq(schema.roles.organizationId, CORRECT_ORG)))
      .limit(1);

    if (!hrRole) {
      [hrRole] = await tx
        .insert(schema.roles)
        .values({ organizationId: CORRECT_ORG, name: "Хүний нөөцийн ажилтан", description: "Хүний нөөцийн модулийн бүрэн эрх", isSystem: false })
        .returning({ id: schema.roles.id });
      console.log("  HR роль              : Автотээврийн-д шинэ үүслээ");
    } else {
      console.log("  HR роль              : аль хэдийн байна");
    }

    const hrKeys = ["hr:read", "hr:write", "employee:read-own"];
    const existingHrPerms = await tx.select({ permissionId: schema.rolePermissions.permissionId })
      .from(schema.rolePermissions)
      .where(eq(schema.rolePermissions.roleId, hrRole.id));
    const existingHrSet = new Set(existingHrPerms.map((r) => r.permissionId));
    const missingHrPerms = hrKeys.map((k) => permMap[k]).filter((id): id is string => !!id && !existingHrSet.has(id));
    if (missingHrPerms.length > 0) {
      await tx.insert(schema.rolePermissions).values(missingHrPerms.map((permissionId) => ({ roleId: hrRole.id, permissionId })));
    }

    // ── 6. Fix user_roles — remove wrong org role, add correct ─
    // Remove any user_roles pointing to roles that belong to WRONG_ORG
    const wrongRoles = await tx.select({ id: schema.roles.id })
      .from(schema.roles)
      .where(eq(schema.roles.organizationId, WRONG_ORG));
    const wrongRoleIds = wrongRoles.map((r) => r.id);

    let removedCount = 0;
    for (const wrongRoleId of wrongRoleIds) {
      const deleted = await tx.delete(schema.userRoles)
        .where(and(eq(schema.userRoles.userId, USER_ID), eq(schema.userRoles.roleId, wrongRoleId)))
        .returning({ id: schema.userRoles.id });
      removedCount += deleted.length;
    }
    console.log(`  user_roles буруу     : ${removedCount} устгагдлаа`);

    // Add user to org-admin role of CORRECT_ORG (idempotent)
    const [alreadyAssigned] = await tx.select({ id: schema.userRoles.id })
      .from(schema.userRoles)
      .where(and(eq(schema.userRoles.userId, USER_ID), eq(schema.userRoles.roleId, orgAdminRole.id)))
      .limit(1);

    if (!alreadyAssigned) {
      await tx.insert(schema.userRoles).values({ userId: USER_ID, roleId: orgAdminRole.id });
      console.log("  user_roles шинэ      : org-admin (Автотээврийн) олгогдлоо");
    } else {
      console.log("  user_roles           : аль хэдийн зөв org-admin дээр байна");
    }
  });

  console.log("\n✅ Бүх засвар амжилттай — транзакц дууслаа.");
  await client.end();
}

main().catch((err) => {
  console.error("\n❌ Алдаа гарсан тул транзакц буцлаа:", err.message ?? err);
  process.exit(1);
});
