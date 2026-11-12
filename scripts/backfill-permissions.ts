/**
 * Backfill: missing permissions insert + all roles update.
 * Safe to run multiple times (onConflictDoNothing + missing-only inserts).
 *
 * Usage:  npx tsx scripts/backfill-permissions.ts
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { eq, and, isNull, inArray } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { QUIZ_TAKE_PERM, QUIZ_TAKER_ROLE_NAME } from "../src/lib/quiz-taker-guard";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

// All permission definitions (must stay in sync with seed.ts)
const PERM_DEFS = [
  { key: "organizations:list",        description: "Байгууллагуудын жагсаалт харах" },
  { key: "organizations:create",      description: "Байгууллага нэмэх" },
  { key: "organizations:update",      description: "Байгууллага засах" },
  { key: "organizations:toggle",      description: "Байгууллагын төлөв өөрчлөх" },
  { key: "units:list",                description: "Нэгжийн бүтэц харах" },
  { key: "units:create",              description: "Нэгж нэмэх" },
  { key: "units:update",              description: "Нэгж засах" },
  { key: "units:toggle",              description: "Нэгжийн төлөв өөрчлөх" },
  { key: "units:delete",              description: "Нэгж устгах" },
  { key: "unit-types:list",           description: "Нэгжийн төрлийн жагсаалт" },
  { key: "unit-types:create",         description: "Нэгжийн төрөл нэмэх" },
  { key: "unit-types:update",         description: "Нэгжийн төрөл засах" },
  { key: "unit-types:delete",         description: "Нэгжийн төрөл устгах" },
  { key: "users:list",                description: "Хэрэглэгчдийн жагсаалт" },
  { key: "users:create",              description: "Хэрэглэгч нэмэх" },
  { key: "users:update",              description: "Хэрэглэгч засах" },
  { key: "users:toggle",              description: "Хэрэглэгчийн төлөв өөрчлөх" },
  { key: "users:delete",              description: "Хэрэглэгч устгах" },
  { key: "positions:list",            description: "Албан тушаалын жагсаалт" },
  { key: "positions:create",          description: "Албан тушаал нэмэх" },
  { key: "positions:update",          description: "Албан тушаал засах" },
  { key: "positions:delete",          description: "Албан тушаал устгах" },
  { key: "roles:list",                description: "Дүрүүдийн жагсаалт" },
  { key: "roles:create",              description: "Дүр нэмэх" },
  { key: "roles:update",              description: "Дүр засах" },
  { key: "roles:delete",              description: "Дүр устгах" },
  { key: "hr:read",                   description: "Ажилчдын жагсаалт, дэлгэрэнгүй харах" },
  { key: "hr:write",                  description: "Ажилтан нэмэх, засах, архивлах" },
  { key: "hr:read-sensitive",         description: "Хууль зүйн мэдээлэл харах, засах (эмзэг)" },
  { key: "employee:read-own",         description: "Өөрийн ажилтаны бүртгэл харах" },
  { key: "meetings:list",             description: "Зөвлөлгөөний жагсаалт харах" },
  { key: "meetings:create",           description: "Зөвлөлгөөн нэмэх" },
  { key: "meetings:update",           description: "Зөвлөлгөөн засах" },
  { key: "evaluation-config:read",    description: "Үнэлгээний тохиргоо харах" },
  { key: "evaluation-config:update",  description: "Үнэлгээний тохиргоо засах" },
  { key: "tasks:assign",              description: "Даалгавар өгөх" },
  { key: "leave:manage",              description: "Нэгжийн амралтын давхцлын дүрэм тохируулах" },
  { key: "announcement:manage",       description: "Зарлал нийтлэх, засах" },
  { key: "safety:manage",             description: "ХАБЭА аюулгүй ажиллагааны заавар засах" },
  { key: "meeting:manage",            description: "Хурал болон үүрэг үүсгэх, засах, устгах (өндөр эрх)" },
  { key: "meeting:evaluate",          description: "Хурлын үүргийн гүйцэтгэлийг үнэлэх" },
  { key: "evaluation:manage",         description: "Гүйцэтгэлийн үнэлгээ эхлүүлэх, удирдах (бүх org)" },
  { key: "evaluation:manage:unit",    description: "Гүйцэтгэлийн үнэлгээ — зөвхөн өөрийн нэгж scope" },
  { key: "hr:read:unit",              description: "HR дашбоард + ажилчдын жагсаалт — зөвхөн өөрийн нэгж scope" },
  { key: "children:read:unit",        description: "Хүүхдийн бүртгэл — зөвхөн өөрийн нэгж scope" },
  { key: "leave:read:unit",           description: "Амралтын календарь + үлдэгдэл — зөвхөн өөрийн нэгж scope" },
  { key: "leave:manage:unit",         description: "Амралтын давхцлын дүрэм — зөвхөн өөрийн нэгж scope" },
  { key: "safety:manage:unit",        description: "ХАБЭА заавар — зөвхөн өөрийн нэгж + дэд scope" },
  { key: "briefing:report:unit",      description: "Танилцсан тайлан — зөвхөн өөрийн нэгж + дэд scope" },
  { key: "schedule:manage",           description: "Цагийн хуваарийн тохиргоо (цагийн төрөл, тохируулга)" },
  { key: "audit:read",                description: "Үйлдлийн лог (audit log) харах" },
  { key: "quiz:manage",              description: "Асуултын сан, ангилал, тест удирдах" },
  { key: "crossword:manage",         description: "Үгийн сүлжээний асуултын сан удирдах" },
  { key: "wordsearch:manage",        description: "Үг олдогын үгийн сан удирдах" },
  { key: "survey:manage",            description: "Судалгаа үүсгэх, удирдах" },
  { key: "review:manage",            description: "360° санал — мөчлөг, ур чадвар, үнэлэгч томилох" },
  { key: "review:manage:unit",       description: "360° санал — зөвхөн өөрийн нэгж + удам дахь ажилтны мөчлөг удирдах" },
  { key: "kpi:manage",               description: "KPI тодорхойлох, гараар утга оруулах" },
  { key: "okr:manage",               description: "OKR — байгууллага/нэгжийн зорилго, мөчлөг удирдах" },
  { key: "okr:manage:unit",          description: "OKR — зөвхөн өөрийн нэгж + удам дахь зорилго удирдах" },
  { key: "badge:manage",             description: "Цол тохируулах, дахин тооцоолох, гараар олгох" },
  { key: QUIZ_TAKE_PERM,             description: "Тест өгөх (зөвхөн өөрт оногдсон тест)" },
];

// Зориулалтын "Тест өгөгч" role — ЗӨВХӨН quiz:take. Org-admin-д quiz:take олгохгүй.
const QUIZ_TAKER_KEYS = [QUIZ_TAKE_PERM];

const ORG_ADMIN_KEYS = [
  "organizations:list", "organizations:update",
  "units:list", "units:create", "units:update", "units:toggle",
  "unit-types:list", "unit-types:create", "unit-types:update",
  "users:list", "users:create", "users:update", "users:toggle",
  "positions:list", "positions:create", "positions:update",
  "roles:list", "roles:create", "roles:update",
  "hr:read", "hr:write", "hr:read-sensitive",
  "meetings:list", "meetings:create", "meetings:update",
  "evaluation-config:read", "evaluation-config:update",
  "tasks:assign", "leave:manage", "announcement:manage", "safety:manage",
  "meeting:manage", "meeting:evaluate", "evaluation:manage", "schedule:manage",
  "audit:read", "quiz:manage", "crossword:manage", "wordsearch:manage", "survey:manage", "review:manage", "kpi:manage",
  "okr:manage", "badge:manage",
  // EVAL-007: parity across seed / backfill / default roles
  "files:manage", "feed:moderate", "values:manage", "positions:delete",
];

async function ensureRolePerms(roleId: string, permIds: string[]) {
  const existing = await db
    .select({ permissionId: schema.rolePermissions.permissionId })
    .from(schema.rolePermissions)
    .where(eq(schema.rolePermissions.roleId, roleId));
  const existingSet = new Set(existing.map((r) => r.permissionId));
  const missing = permIds.filter((id) => id && !existingSet.has(id));
  if (missing.length > 0) {
    await db.insert(schema.rolePermissions).values(missing.map((permissionId) => ({ roleId, permissionId })));
  }
  return missing.length;
}

async function main() {
  // 1. Permissions table-д дутуу permission-уудыг insert хийнэ
  console.log("1️⃣  Permissions table шинэчилж байна...");
  await db.insert(schema.permissions).values(PERM_DEFS).onConflictDoNothing();
  const allPerms = await db.select().from(schema.permissions);
  const permMap = Object.fromEntries(allPerms.map((p) => [p.key, p.id]));
  console.log(`   ✅ ${allPerms.length} нийт permission`);

  // 2. Super-admin системийн дүрд бүх эрх
  console.log("\n2️⃣  Super-admin дүрийг шинэчилж байна...");
  const [superAdminRole] = await db
    .select({ id: schema.roles.id })
    .from(schema.roles)
    .where(and(eq(schema.roles.name, "super-admin"), eq(schema.roles.isSystem, true), isNull(schema.roles.organizationId)))
    .limit(1);

  if (superAdminRole) {
    const added = await ensureRolePerms(superAdminRole.id, allPerms.map((p) => p.id));
    console.log(`   ✅ super-admin: +${added} эрх нэмэгдлээ`);
  } else {
    console.log("   ⚠️  super-admin систем дүр олдсонгүй (seed хийгдсэн үү?)");
  }

  // 3. Бүх org-ийн org-admin дүрд тогтсон эрхийн жагсаалт
  console.log("\n3️⃣  Байгууллага бүрийн org-admin дүрийг шинэчилж байна...");
  const orgs = await db
    .select({ id: schema.organizations.id, name: schema.organizations.name })
    .from(schema.organizations);

  const orgAdminPermIds = ORG_ADMIN_KEYS.map((k) => permMap[k]).filter(Boolean) as string[];

  for (const org of orgs) {
    const [orgAdminRole] = await db
      .select({ id: schema.roles.id })
      .from(schema.roles)
      .where(and(eq(schema.roles.name, "org-admin"), eq(schema.roles.organizationId, org.id)))
      .limit(1);

    if (!orgAdminRole) {
      console.log(`   ⚠️  ${org.name}: org-admin дүр байхгүй`);
      continue;
    }

    const added = await ensureRolePerms(orgAdminRole.id, orgAdminPermIds);
    console.log(`   ✅ ${org.name}: +${added} эрх нэмэгдлээ`);
  }

  // 4. Байгууллага бүрд "Тест өгөгч" role (зөвхөн quiz:take) — select-or-insert
  console.log("\n4️⃣  Байгууллага бүрийн \"Тест өгөгч\" дүрийг үүсгэж байна...");
  const quizTakerPermIds = QUIZ_TAKER_KEYS.map((k) => permMap[k]).filter(Boolean) as string[];
  for (const org of orgs) {
    let [role] = await db
      .select({ id: schema.roles.id })
      .from(schema.roles)
      .where(and(eq(schema.roles.name, QUIZ_TAKER_ROLE_NAME), eq(schema.roles.organizationId, org.id)))
      .limit(1);
    if (!role) {
      [role] = await db
        .insert(schema.roles)
        .values({
          organizationId: org.id,
          name: QUIZ_TAKER_ROLE_NAME,
          description: "Зөвхөн өөрт оногдсон тест өгөх (системийн бусад хэсэгт хандахгүй)",
          isSystem: false,
        })
        .returning({ id: schema.roles.id });
    }
    const added = await ensureRolePerms(role.id, quizTakerPermIds);
    console.log(`   ✅ ${org.name}: "Тест өгөгч" дүр бэлэн (+${added} эрх)`);
  }

  console.log("\n✅ Бүгд дууслаа. Dev сервер дахин эхлүүлнэ үү.");
  await client.end();
}

main().catch((err) => {
  console.error("Алдаа:", err);
  process.exit(1);
});
