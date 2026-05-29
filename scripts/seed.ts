import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { hashPassword } from "@better-auth/utils/password";
import * as schema from "../src/db/schema";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

async function seed() {
  console.log("🌱 Seed эхэлж байна...");

  // Clean in FK order
  await db.delete(schema.accounts);
  await db.delete(schema.sessions);
  await db.delete(schema.userRoles);
  await db.delete(schema.rolePermissions);
  await db.delete(schema.userOrgUnits);
  await db.delete(schema.users);
  await db.delete(schema.roles);
  await db.delete(schema.permissions);
  await db.delete(schema.positions);
  await db.delete(schema.orgUnits);
  await db.delete(schema.organizations);
  console.log("🗑️  Хуучин өгөгдөл устгагдлаа.");

  // ── 1. Байгууллага ──────────────────────────────────────────
  const [org] = await db
    .insert(schema.organizations)
    .values({ name: "TaskFlow Demo", slug: "taskflow-demo", brandColor: "#6366f1" })
    .returning();
  console.log("✅ Байгууллага:", org.name);

  // ── 2. Permissions ─────────────────────────────────────────
  const permDefs = [
    { key: "organizations:list",   description: "Байгууллагуудын жагсаалт харах" },
    { key: "organizations:create", description: "Байгууллага нэмэх" },
    { key: "organizations:update", description: "Байгууллага засах" },
    { key: "organizations:toggle", description: "Байгууллагын төлөв өөрчлөх" },
    { key: "users:list",           description: "Хэрэглэгчдийн жагсаалт" },
    { key: "users:create",         description: "Хэрэглэгч нэмэх" },
    { key: "users:update",         description: "Хэрэглэгч засах" },
    { key: "users:delete",         description: "Хэрэглэгч устгах" },
  ];
  const insertedPerms = await db
    .insert(schema.permissions)
    .values(permDefs)
    .returning();
  console.log(`✅ ${insertedPerms.length} permission үүслээ.`);

  // ── 3. Roles ───────────────────────────────────────────────
  const [superAdminRole] = await db
    .insert(schema.roles)
    .values({ name: "super-admin", description: "Системийн супер админ", isSystem: true })
    .returning();

  const [orgAdminRole] = await db
    .insert(schema.roles)
    .values({
      organizationId: org.id,
      name: "org-admin",
      description: "Байгууллагын администратор",
      isSystem: false,
    })
    .returning();
  console.log("✅ Roles: super-admin, org-admin үүслээ.");

  // ── 4. Role permissions ────────────────────────────────────
  const permMap = Object.fromEntries(insertedPerms.map((p) => [p.key, p.id]));

  // super-admin gets everything
  await db.insert(schema.rolePermissions).values(
    insertedPerms.map((p) => ({ roleId: superAdminRole.id, permissionId: p.id }))
  );

  // org-admin gets list + update own org (no create, no toggle)
  const orgAdminKeys = ["organizations:list", "organizations:update", "users:list", "users:create", "users:update"];
  await db.insert(schema.rolePermissions).values(
    orgAdminKeys.map((key) => ({ roleId: orgAdminRole.id, permissionId: permMap[key] }))
  );
  console.log("✅ Role permissions зааглагдлаа.");

  // ── 5. Admin хэрэглэгч ────────────────────────────────────
  const password = "Admin1234!";
  const hashed = await hashPassword(password);

  const [user] = await db
    .insert(schema.users)
    .values({
      organizationId: org.id,
      email: "admin@taskflow.mn",
      lastName: "Админ",
      firstName: "Систем",
      name: "Систем Админ",
      emailVerified: true,
      passwordHash: hashed,
    })
    .returning();
  console.log("✅ Хэрэглэгч:", user.email);

  // ── 6. Better-Auth account ────────────────────────────────
  const { randomUUID } = await import("crypto");
  await db.insert(schema.accounts).values({
    id: randomUUID(),
    userId: user.id,
    accountId: user.id,
    providerId: "credential",
    password: hashed,
  });

  // ── 7. Assign super-admin role to seed user ───────────────
  await db.insert(schema.userRoles).values({
    userId: user.id,
    roleId: superAdminRole.id,
  });
  console.log("✅ Super-admin роль зааглагдлаа.");

  console.log("\n──────────────────────────────────");
  console.log("  Нэвтрэх мэдээлэл:");
  console.log("  Имэйл   : admin@taskflow.mn");
  console.log("  Нууц үг : Admin1234!");
  console.log("──────────────────────────────────\n");

  await client.end();
}

seed().catch((err) => {
  console.error("Seed алдаа:", err);
  process.exit(1);
});
