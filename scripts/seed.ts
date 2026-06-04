import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { hashPassword } from "@better-auth/utils/password";
import * as schema from "../src/db/schema";
import { getDefaultUnitTypeValues } from "../src/lib/unit-types-defaults";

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
  await db.delete(schema.taskProgress);
  await db.delete(schema.tasks);
  await db.delete(schema.meetings);
  await db.delete(schema.evaluations);
  await db.delete(schema.fulfillments);
  await db.delete(schema.planItems);
  await db.delete(schema.plans);
  await db.delete(schema.gradeScale);
  await db.delete(schema.evaluationCriteria);
  await db.delete(schema.users);
  await db.delete(schema.roles);
  await db.delete(schema.permissions);
  await db.delete(schema.positions);
  await db.delete(schema.orgUnits);
  await db.delete(schema.unitTypes);
  await db.delete(schema.organizations);
  console.log("🗑️  Хуучин өгөгдөл устгагдлаа.");

  // ── 1. Байгууллага ──────────────────────────────────────────
  const [org] = await db
    .insert(schema.organizations)
    .values({ name: "TaskFlow Demo", slug: "taskflow-demo", brandColor: "#6366f1" })
    .returning();
  console.log("✅ Байгууллага:", org.name);

  // ── 2. Нэгжийн төрлүүд ─────────────────────────────────────
  const insertedUnitTypes = await db
    .insert(schema.unitTypes)
    .values(getDefaultUnitTypeValues(org.id))
    .returning();
  const typeMap = Object.fromEntries(insertedUnitTypes.map((t) => [t.name, t.id]));
  console.log(`✅ ${insertedUnitTypes.length} нэгжийн төрөл үүслээ.`);

  // ── 3. Permissions ─────────────────────────────────────────
  const permDefs = [
    // Organizations
    { key: "organizations:list",   description: "Байгууллагуудын жагсаалт харах" },
    { key: "organizations:create", description: "Байгууллага нэмэх" },
    { key: "organizations:update", description: "Байгууллага засах" },
    { key: "organizations:toggle", description: "Байгууллагын төлөв өөрчлөх" },
    // Org units
    { key: "units:list",           description: "Нэгжийн бүтэц харах" },
    { key: "units:create",         description: "Нэгж нэмэх" },
    { key: "units:update",         description: "Нэгж засах" },
    { key: "units:toggle",         description: "Нэгжийн төлөв өөрчлөх" },
    { key: "units:delete",         description: "Нэгж устгах" },
    // Unit types
    { key: "unit-types:list",      description: "Нэгжийн төрлийн жагсаалт" },
    { key: "unit-types:create",    description: "Нэгжийн төрөл нэмэх" },
    { key: "unit-types:update",    description: "Нэгжийн төрөл засах" },
    { key: "unit-types:delete",    description: "Нэгжийн төрөл устгах" },
    // Users
    { key: "users:list",           description: "Хэрэглэгчдийн жагсаалт" },
    { key: "users:create",         description: "Хэрэглэгч нэмэх" },
    { key: "users:update",         description: "Хэрэглэгч засах" },
    { key: "users:toggle",         description: "Хэрэглэгчийн төлөв өөрчлөх" },
    { key: "users:delete",         description: "Хэрэглэгч устгах" },
    // Positions
    { key: "positions:list",       description: "Албан тушаалын жагсаалт" },
    { key: "positions:create",     description: "Албан тушаал нэмэх" },
    { key: "positions:update",     description: "Албан тушаал засах" },
    { key: "positions:delete",     description: "Албан тушаал устгах" },
    // Roles
    { key: "roles:list",           description: "Дүрүүдийн жагсаалт" },
    { key: "roles:create",         description: "Дүр нэмэх" },
    { key: "roles:update",         description: "Дүр засах" },
    { key: "roles:delete",         description: "Дүр устгах" },
    // Plans
    { key: "plans:list",           description: "Төлөвлөгөөний жагсаалт харах" },
    { key: "plans:create",         description: "Төлөвлөгөө нэмэх" },
    { key: "plans:update",         description: "Төлөвлөгөө засах" },
    { key: "plans:status",         description: "Төлөвлөгөөний статус өөрчлөх" },
    { key: "plans:reopen",         description: "Хаагдсан төлөвлөгөөг дахин нээх" },
    { key: "plans:delete",         description: "Төлөвлөгөө устгах" },
    // Plan items
    { key: "plan-items:create",    description: "Зорилт нэмэх" },
    { key: "plan-items:update",    description: "Зорилт засах" },
    { key: "plan-items:delete",    description: "Зорилт устгах" },
    // Tasks
    { key: "tasks:list",           description: "Даалгаврын жагсаалт харах" },
    { key: "tasks:create",         description: "Даалгавар нэмэх" },
    { key: "tasks:update",         description: "Даалгавар засах" },
    { key: "tasks:delete",         description: "Даалгавар цуцлах" },
    { key: "tasks:progress",       description: "Бусдын даалгаврын явцыг тайлагнах" },
    { key: "tasks:evaluate",       description: "Шуурхай үүргийн үнэлгээ өгөх" },
    // Fulfillments
    { key: "fulfillments:list",    description: "Биелэлтийн жагсаалт харах" },
    { key: "fulfillments:create",  description: "Биелэлт бүртгэх" },
    { key: "fulfillments:update",  description: "Биелэлт засах" },
    { key: "fulfillments:submit",  description: "Биелэлт илгээх" },
    { key: "fulfillments:approve", description: "Биелэлт баталгаажуулах/татгалзах" },
    // Evaluations
    { key: "evaluations:list",     description: "Үнэлгээний жагсаалт харах" },
    { key: "evaluations:create",   description: "Үнэлгээ өгөх" },
    { key: "evaluations:update",   description: "Үнэлгээ засах" },
    { key: "evaluations:finalize", description: "Үнэлгээг дүгнэлт болгох/дахин нээх" },
    // Evaluation config
    { key: "evaluation-config:read",   description: "Үнэлгээний тохиргоо харах" },
    { key: "evaluation-config:update", description: "Үнэлгээний тохиргоо засах" },
    // Meetings
    { key: "meetings:list",        description: "Хурлын жагсаалт харах" },
    { key: "meetings:create",      description: "Хурал нэмэх / үүрэг хуваарилах" },
    { key: "meetings:update",      description: "Хурлын мэдээлэл засах" },
    { key: "meetings:delete",      description: "Хурал устгах" },
    // Reports
    { key: "reports:view",         description: "Тайлан харах" },
    { key: "reports:export",       description: "Тайлан экспорт хийх" },
  ];
  const insertedPerms = await db
    .insert(schema.permissions)
    .values(permDefs)
    .returning();
  console.log(`✅ ${insertedPerms.length} permission үүслээ.`);

  const permMap = Object.fromEntries(insertedPerms.map((p) => [p.key, p.id]));

  // ── 4. Roles ───────────────────────────────────────────────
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

  // ── 5. Role permissions ────────────────────────────────────
  await db.insert(schema.rolePermissions).values(
    insertedPerms.map((p) => ({ roleId: superAdminRole.id, permissionId: p.id }))
  );

  const orgAdminKeys = [
    "organizations:list", "organizations:update",
    "units:list", "units:create", "units:update", "units:toggle",
    "unit-types:list", "unit-types:create", "unit-types:update",
    "users:list", "users:create", "users:update", "users:toggle",
    "positions:list", "positions:create", "positions:update",
    "roles:list", "roles:create", "roles:update",
    "plans:list", "plans:create", "plans:update", "plans:status", "plans:reopen", "plans:delete",
    "plan-items:create", "plan-items:update", "plan-items:delete",
    "tasks:list", "tasks:create", "tasks:update", "tasks:delete", "tasks:progress", "tasks:evaluate",
    "fulfillments:list", "fulfillments:create", "fulfillments:update",
    "fulfillments:submit", "fulfillments:approve",
    "evaluations:list", "evaluations:create", "evaluations:update", "evaluations:finalize",
    "evaluation-config:read", "evaluation-config:update",
    "meetings:list", "meetings:create", "meetings:update", "meetings:delete",
    "reports:view", "reports:export",
  ];
  await db.insert(schema.rolePermissions).values(
    orgAdminKeys.map((key) => ({ roleId: orgAdminRole.id, permissionId: permMap[key] }))
  );
  console.log("✅ Role permissions зааглагдлаа.");

  // ── 6. Admin хэрэглэгч ────────────────────────────────────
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

  // ── 7. Better-Auth account ────────────────────────────────
  const { randomUUID } = await import("crypto");
  await db.insert(schema.accounts).values({
    id: randomUUID(),
    userId: user.id,
    accountId: user.id,
    providerId: "credential",
    password: hashed,
  });

  // ── 8. Assign super-admin role ───────────────────────────
  await db.insert(schema.userRoles).values({
    userId: user.id,
    roleId: superAdminRole.id,
  });
  console.log("✅ Super-admin роль зааглагдлаа.");

  // ── 9. Evaluation config (criteria + grade scale) ────────
  await db.insert(schema.evaluationCriteria).values([
    {
      organizationId: org.id,
      key: "plan_fulfillment",
      label: "Төлөвлөгөөний биелэлт",
      weight: "70",
      orderIndex: 0,
    },
    {
      organizationId: org.id,
      key: "director_tasks",
      label: "Захирлын үүргийн биелэлт",
      weight: "30",
      orderIndex: 1,
    },
  ]);

  await db.insert(schema.gradeScale).values([
    { organizationId: org.id, grade: "A", minScore: "90", maxScore: "100", label: "Маш сайн",  orderIndex: 0 },
    { organizationId: org.id, grade: "B", minScore: "80", maxScore: "89",  label: "Сайн",      orderIndex: 1 },
    { organizationId: org.id, grade: "C", minScore: "70", maxScore: "79",  label: "Дунд",      orderIndex: 2 },
    { organizationId: org.id, grade: "D", minScore: "60", maxScore: "69",  label: "Хангалттай", orderIndex: 3 },
    { organizationId: org.id, grade: "F", minScore: "0",  maxScore: "59",  label: "Хангалтгүй", orderIndex: 4 },
  ]);
  console.log("✅ Анхдагч үнэлгээний тохиргоо үүслээ.");

  // ── 10. Demo org units (hierarchical) ─────────────────────
  const [branch] = await db
    .insert(schema.orgUnits)
    .values({
      organizationId: org.id,
      name: "Төв салбар",
      code: "HQ",
      unitTypeId: typeMap["Газ"] ?? null,
      orderIndex: 0,
      isActive: true,
    })
    .returning();

  const [dept1] = await db
    .insert(schema.orgUnits)
    .values({
      organizationId: org.id,
      parentId: branch.id,
      name: "Санхүүгийн хэлтэс",
      code: "FIN",
      unitTypeId: typeMap["Хэлтэс"] ?? null,
      orderIndex: 0,
      isActive: true,
    })
    .returning();

  const [dept2] = await db
    .insert(schema.orgUnits)
    .values({
      organizationId: org.id,
      parentId: branch.id,
      name: "Хүний нөөцийн хэлтэс",
      code: "HR",
      unitTypeId: typeMap["Хэлтэс"] ?? null,
      orderIndex: 1,
      isActive: true,
    })
    .returning();

  await db.insert(schema.orgUnits).values([
    {
      organizationId: org.id,
      parentId: dept1.id,
      name: "Нягтлан бодох алба",
      code: "ACC",
      unitTypeId: typeMap["Алба"] ?? null,
      orderIndex: 0,
      isActive: true,
    },
    {
      organizationId: org.id,
      parentId: dept1.id,
      name: "Төлөвлөлтийн алба",
      code: "PLAN",
      unitTypeId: typeMap["Алба"] ?? null,
      orderIndex: 1,
      isActive: true,
    },
    {
      organizationId: org.id,
      parentId: dept2.id,
      name: "Сургалтын алба",
      code: "TRN",
      unitTypeId: typeMap["Алба"] ?? null,
      orderIndex: 0,
      isActive: true,
    },
  ]);
  console.log("✅ Demo нэгжийн бүтэц үүслээ (газ → хэлтэс → алба).");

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
