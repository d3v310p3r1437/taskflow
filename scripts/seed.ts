import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { eq, and, isNull } from "drizzle-orm";
import { hashPassword } from "@better-auth/utils/password";
import * as schema from "../src/db/schema";
import { getDefaultUnitTypeValues } from "../src/lib/unit-types-defaults";
import { BADGE_SEED, TIER_COLOR } from "../src/lib/badges/seed-data";
import { QUIZ_TAKE_PERM, QUIZ_TAKER_ROLE_NAME } from "../src/lib/quiz-taker-guard";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

// Ensure roleId has every permissionId in the list; skip existing ones.
async function ensureRolePerms(roleId: string, permIds: string[]): Promise<number> {
  const existing = await db
    .select({ permissionId: schema.rolePermissions.permissionId })
    .from(schema.rolePermissions)
    .where(eq(schema.rolePermissions.roleId, roleId));
  const existingSet = new Set(existing.map((r) => r.permissionId));
  const missing = permIds.filter((id) => id && !existingSet.has(id));
  if (missing.length > 0) {
    await db.insert(schema.rolePermissions).values(
      missing.map((permissionId) => ({ roleId, permissionId })),
    );
  }
  return missing.length;
}

async function seed() {
  console.log("🌱 Seed эхэлж байна (идемпотент — өгөгдөл устгахгүй)...\n");

  // ── 1. Байгууллага ──────────────────────────────────────────
  const SLUG = "taskflow-demo";
  let [org] = await db
    .select()
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, SLUG))
    .limit(1);
  if (!org) {
    [org] = await db
      .insert(schema.organizations)
      .values({ name: "TaskFlow Demo", slug: SLUG, brandColor: "#6366f1" })
      .returning();
    console.log("✅ Байгууллага үүслээ:", org.name);
  } else {
    console.log("ℹ️  Байгууллага байна:", org.name);
  }

  // ── 2. Нэгжийн төрлүүд ─────────────────────────────────────
  const defaultTypes = getDefaultUnitTypeValues(org.id);
  const existingTypes = await db
    .select()
    .from(schema.unitTypes)
    .where(eq(schema.unitTypes.organizationId, org.id));
  const existingTypeNames = new Set(existingTypes.map((t) => t.name));
  const missingTypes = defaultTypes.filter((t) => !existingTypeNames.has(t.name));
  if (missingTypes.length > 0) {
    await db.insert(schema.unitTypes).values(missingTypes);
    console.log(`✅ ${missingTypes.length} нэгжийн төрөл нэмэгдлээ.`);
  }
  const allUnitTypes = await db
    .select()
    .from(schema.unitTypes)
    .where(eq(schema.unitTypes.organizationId, org.id));
  const typeMap = Object.fromEntries(allUnitTypes.map((t) => [t.name, t.id]));
  console.log(`ℹ️  Нэгжийн төрөл: ${allUnitTypes.length} нийт.`);

  // ── 3. Permissions (key is UNIQUE — onConflictDoNothing аюулгүй) ─

  // meeting:assign устаршсан эрхийг DB-с цэвэрлэх (идемпотент)
  const [assignPerm] = await db
    .select({ id: schema.permissions.id })
    .from(schema.permissions)
    .where(eq(schema.permissions.key, "meeting:assign"))
    .limit(1);
  if (assignPerm) {
    await db.delete(schema.rolePermissions).where(eq(schema.rolePermissions.permissionId, assignPerm.id));
    await db.delete(schema.permissions).where(eq(schema.permissions.id, assignPerm.id));
    console.log("✅ meeting:assign устаршсан эрхийг цэвэрлэв.");
  }

  const permDefs = [
    { key: "organizations:list",   description: "Байгууллагуудын жагсаалт харах" },
    { key: "organizations:create", description: "Байгууллага нэмэх" },
    { key: "organizations:update", description: "Байгууллага засах" },
    { key: "organizations:toggle", description: "Байгууллагын төлөв өөрчлөх" },
    { key: "units:list",           description: "Нэгжийн бүтэц харах" },
    { key: "units:create",         description: "Нэгж нэмэх" },
    { key: "units:update",         description: "Нэгж засах" },
    { key: "units:toggle",         description: "Нэгжийн төлөв өөрчлөх" },
    { key: "units:delete",         description: "Нэгж устгах" },
    { key: "unit-types:list",      description: "Нэгжийн төрлийн жагсаалт" },
    { key: "unit-types:create",    description: "Нэгжийн төрөл нэмэх" },
    { key: "unit-types:update",    description: "Нэгжийн төрөл засах" },
    { key: "unit-types:delete",    description: "Нэгжийн төрөл устгах" },
    { key: "users:list",           description: "Хэрэглэгчдийн жагсаалт" },
    { key: "users:create",         description: "Хэрэглэгч нэмэх" },
    { key: "users:update",         description: "Хэрэглэгч засах" },
    { key: "users:toggle",         description: "Хэрэглэгчийн төлөв өөрчлөх" },
    { key: "users:delete",         description: "Хэрэглэгч устгах" },
    { key: "positions:list",       description: "Албан тушаалын жагсаалт" },
    { key: "positions:create",     description: "Албан тушаал нэмэх" },
    { key: "positions:update",     description: "Албан тушаал засах" },
    { key: "positions:delete",     description: "Албан тушаал устгах" },
    { key: "roles:list",           description: "Дүрүүдийн жагсаалт" },
    { key: "roles:create",         description: "Дүр нэмэх" },
    { key: "roles:update",         description: "Дүр засах" },
    { key: "roles:delete",         description: "Дүр устгах" },
    { key: "hr:read",              description: "Ажилчдын жагсаалт, дэлгэрэнгүй харах" },
    { key: "hr:write",             description: "Ажилтан нэмэх, засах, архивлах" },
    { key: "hr:read-sensitive",    description: "Хууль зүйн мэдээлэл харах, засах (эмзэг)" },
    { key: "employee:read-own",    description: "Өөрийн ажилтаны бүртгэл харах" },
    { key: "meetings:list",        description: "Зөвлөлгөөний жагсаалт харах" },
    { key: "meetings:create",      description: "Зөвлөлгөөн нэмэх" },
    { key: "meetings:update",      description: "Зөвлөлгөөн засах" },
    { key: "evaluation-config:read",   description: "Үнэлгээний тохиргоо харах" },
    { key: "evaluation-config:update", description: "Үнэлгээний тохиргоо засах" },
    { key: "tasks:assign",             description: "Даалгавар өгөх" },
    { key: "leave:manage",             description: "Нэгжийн амралтын давхцлын дүрэм тохируулах" },
    { key: "announcement:manage",      description: "Зарлал нийтлэх, засах" },
    { key: "safety:manage",            description: "ХАБЭА аюулгүй ажиллагааны заавар засах" },
    { key: "meeting:manage",           description: "Хурал болон үүрэг үүсгэх, засах, устгах (өндөр эрх)" },
    { key: "meeting:evaluate",         description: "Хурлын үүргийн гүйцэтгэлийг үнэлэх" },
    { key: "evaluation:manage",        description: "Гүйцэтгэлийн үнэлгээ эхлүүлэх, удирдах (бүх org)" },
    { key: "evaluation:manage:unit",   description: "Гүйцэтгэлийн үнэлгээ — зөвхөн өөрийн нэгж scope" },
    { key: "hr:read:unit",             description: "HR дашбоард + ажилчдын жагсаалт — зөвхөн өөрийн нэгж scope" },
    { key: "children:read:unit",       description: "Хүүхдийн бүртгэл — зөвхөн өөрийн нэгж scope" },
    { key: "leave:read:unit",          description: "Амралтын календарь + үлдэгдэл — зөвхөн өөрийн нэгж scope" },
    { key: "leave:manage:unit",        description: "Амралтын давхцлын дүрэм — зөвхөн өөрийн нэгж scope" },
    { key: "safety:manage:unit",       description: "ХАБЭА заавар — зөвхөн өөрийн нэгж + дэд scope" },
    { key: "briefing:report:unit",     description: "Танилцсан тайлан — зөвхөн өөрийн нэгж + дэд scope" },
    { key: "schedule:manage",          description: "Цагийн хуваарийн тохиргоо (цагийн төрөл, тохируулга)" },
    { key: "audit:read",               description: "Үйлдлийн лог (audit log) харах" },
    { key: "files:manage",             description: "Файлын санд хавтас үүсгэх, файл хуулах, устгах" },
    { key: "feed:moderate",            description: "Мэдээллийн урсгалаас дурын пост/сэтгэгдэл устгах" },
    { key: "values:manage",            description: "Байгууллагын үнэт зүйлс удирдах" },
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
  await db.insert(schema.permissions).values(permDefs).onConflictDoNothing();
  const allPerms = await db.select().from(schema.permissions);
  const permMap = Object.fromEntries(allPerms.map((p) => [p.key, p.id]));
  console.log(`ℹ️  Permission: ${allPerms.length} нийт.`);

  // ── 4. Roles (no unique constraint — select-first) ──────────
  let [superAdminRole] = await db
    .select()
    .from(schema.roles)
    .where(
      and(
        eq(schema.roles.name, "super-admin"),
        eq(schema.roles.isSystem, true),
        isNull(schema.roles.organizationId),
      ),
    )
    .limit(1);
  if (!superAdminRole) {
    [superAdminRole] = await db
      .insert(schema.roles)
      .values({ name: "super-admin", description: "Системийн супер админ", isSystem: true })
      .returning();
    console.log("✅ super-admin роль үүслээ.");
  }

  let [orgAdminRole] = await db
    .select()
    .from(schema.roles)
    .where(
      and(eq(schema.roles.name, "org-admin"), eq(schema.roles.organizationId, org.id)),
    )
    .limit(1);
  if (!orgAdminRole) {
    [orgAdminRole] = await db
      .insert(schema.roles)
      .values({
        organizationId: org.id,
        name: "org-admin",
        description: "Байгууллагын администратор",
        isSystem: false,
      })
      .returning();
    console.log("✅ org-admin роль үүслээ.");
  }

  let [hrRole] = await db
    .select()
    .from(schema.roles)
    .where(
      and(
        eq(schema.roles.name, "Хүний нөөцийн ажилтан"),
        eq(schema.roles.organizationId, org.id),
      ),
    )
    .limit(1);
  if (!hrRole) {
    [hrRole] = await db
      .insert(schema.roles)
      .values({
        organizationId: org.id,
        name: "Хүний нөөцийн ажилтан",
        description: "Хүний нөөцийн модулийн бүрэн эрх",
        isSystem: false,
      })
      .returning();
    console.log("✅ HR роль үүслээ.");
  }

  // "Тест өгөгч" role — зөвхөн quiz:take (org-admin-д quiz:take олгохгүй)
  let [quizTakerRole] = await db
    .select()
    .from(schema.roles)
    .where(
      and(
        eq(schema.roles.name, QUIZ_TAKER_ROLE_NAME),
        eq(schema.roles.organizationId, org.id),
      ),
    )
    .limit(1);
  if (!quizTakerRole) {
    [quizTakerRole] = await db
      .insert(schema.roles)
      .values({
        organizationId: org.id,
        name: QUIZ_TAKER_ROLE_NAME,
        description: "Зөвхөн өөрт оногдсон тест өгөх (системийн бусад хэсэгт хандахгүй)",
        isSystem: false,
      })
      .returning();
    console.log("✅ Тест өгөгч роль үүслээ.");
  }

  // ── 5. Role permissions (select-first, insert missing) ──────
  const orgAdminKeys = [
    "organizations:list", "organizations:update",
    "units:list", "units:create", "units:update", "units:toggle",
    "unit-types:list", "unit-types:create", "unit-types:update",
    "users:list", "users:create", "users:update", "users:toggle",
    "positions:list", "positions:create", "positions:update",
    "roles:list", "roles:create", "roles:update",
    "hr:read", "hr:write", "hr:read-sensitive",
    "meetings:list", "meetings:create", "meetings:update",
    "evaluation-config:read", "evaluation-config:update",
    "tasks:assign",
    "leave:manage",
    "announcement:manage",
    "safety:manage",
    "meeting:manage",
    "meeting:evaluate",
    "evaluation:manage",
    "schedule:manage",
    "audit:read",
    "files:manage",
    "feed:moderate",
    "values:manage",
    "quiz:manage",
    "crossword:manage",
    "wordsearch:manage",
    "survey:manage",
    "review:manage",
    "kpi:manage",
    "okr:manage",
    "badge:manage",
      // EVAL-007: parity across seed / backfill / default roles
    "positions:delete",
];
  const hrKeys = ["hr:read", "hr:write", "employee:read-own"];
  const quizTakerKeys = [QUIZ_TAKE_PERM];

  const [saAdded, oaAdded, hrAdded, qtAdded] = await Promise.all([
    ensureRolePerms(superAdminRole.id, allPerms.map((p) => p.id)),
    ensureRolePerms(orgAdminRole.id, orgAdminKeys.map((k) => permMap[k]).filter(Boolean)),
    ensureRolePerms(hrRole.id, hrKeys.map((k) => permMap[k]).filter(Boolean)),
    ensureRolePerms(quizTakerRole.id, quizTakerKeys.map((k) => permMap[k]).filter(Boolean)),
  ]);
  if (saAdded + oaAdded + hrAdded + qtAdded > 0) {
    console.log(`✅ Role permissions нэмэгдлээ: super-admin +${saAdded}, org-admin +${oaAdded}, hr +${hrAdded}, тест өгөгч +${qtAdded}.`);
  } else {
    console.log("ℹ️  Role permissions бүгд байна.");
  }

  // ── 6. Admin хэрэглэгч (email is UNIQUE) ───────────────────
  const ADMIN_EMAIL = "admin@taskflow.mn";
  let [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, ADMIN_EMAIL))
    .limit(1);
  if (!user) {
    const hashed = await hashPassword("Admin1234!");
    [user] = await db
      .insert(schema.users)
      .values({
        organizationId: org.id,
        email: ADMIN_EMAIL,
        lastName: "Админ",
        firstName: "Систем",
        name: "Систем Админ",
        emailVerified: true,
        passwordHash: hashed,
      })
      .returning();
    console.log("✅ Хэрэглэгч үүслээ:", user.email);

    // Better-Auth account — create alongside the user
    const { randomUUID } = await import("crypto");
    await db.insert(schema.accounts).values({
      id: randomUUID(),
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password: hashed,
    });
  } else {
    console.log("ℹ️  Хэрэглэгч байна:", user.email);
  }

  // ── 7. User role ────────────────────────────────────────────
  const [existingUserRole] = await db
    .select()
    .from(schema.userRoles)
    .where(
      and(
        eq(schema.userRoles.userId, user.id),
        eq(schema.userRoles.roleId, superAdminRole.id),
      ),
    )
    .limit(1);
  if (!existingUserRole) {
    await db.insert(schema.userRoles).values({ userId: user.id, roleId: superAdminRole.id });
    console.log("✅ Super-admin роль зааглагдлаа.");
  }

  // ── 8. Org units (select-or-insert by code) ─────────────────
  async function getOrCreateUnit(values: {
    code: string;
    name: string;
    unitTypeId?: string | null;
    parentId?: string | null;
    orderIndex: number;
  }) {
    const [existing] = await db
      .select()
      .from(schema.orgUnits)
      .where(
        and(
          eq(schema.orgUnits.organizationId, org.id),
          eq(schema.orgUnits.code, values.code),
        ),
      )
      .limit(1);
    if (existing) return existing;
    const [created] = await db
      .insert(schema.orgUnits)
      .values({ ...values, organizationId: org.id, isActive: true })
      .returning();
    return created;
  }

  const branch = await getOrCreateUnit({
    name: "Төв салбар", code: "HQ",
    unitTypeId: typeMap["Газ"] ?? null, orderIndex: 0,
  });
  const dept1 = await getOrCreateUnit({
    name: "Санхүүгийн хэлтэс", code: "FIN",
    unitTypeId: typeMap["Хэлтэс"] ?? null, parentId: branch.id, orderIndex: 0,
  });
  const dept2 = await getOrCreateUnit({
    name: "Хүний нөөцийн хэлтэс", code: "HR",
    unitTypeId: typeMap["Хэлтэс"] ?? null, parentId: branch.id, orderIndex: 1,
  });
  await getOrCreateUnit({
    name: "Нягтлан бодох алба", code: "ACC",
    unitTypeId: typeMap["Алба"] ?? null, parentId: dept1.id, orderIndex: 0,
  });
  await getOrCreateUnit({
    name: "Төлөвлөлтийн алба", code: "PLAN",
    unitTypeId: typeMap["Алба"] ?? null, parentId: dept1.id, orderIndex: 1,
  });
  await getOrCreateUnit({
    name: "Сургалтын алба", code: "TRN",
    unitTypeId: typeMap["Алба"] ?? null, parentId: dept2.id, orderIndex: 0,
  });
  console.log("✅ Нэгжийн бүтэц (газ → хэлтэс → алба).");

  // ── 9. Цол (idempotent — org+key UNIQUE) ────────────────────
  await db
    .insert(schema.badgeDefinitions)
    .values(
      BADGE_SEED.map((b, idx) => ({
        organizationId: org.id,
        key:            b.key,
        name:           b.name,
        description:    b.description,
        icon:           b.icon,
        metricSource:   b.metricSource,
        autoMetric:     b.autoMetric,
        sortOrder:      idx,
      })),
    )
    .onConflictDoNothing();
  const badgeDefs = await db
    .select({ id: schema.badgeDefinitions.id, key: schema.badgeDefinitions.key })
    .from(schema.badgeDefinitions)
    .where(eq(schema.badgeDefinitions.organizationId, org.id));
  const badgeIdByKey = new Map(badgeDefs.map((d) => [d.key, d.id]));
  const badgeTierRows = BADGE_SEED.flatMap((b) => {
    const defId = badgeIdByKey.get(b.key);
    if (!defId) return [];
    return b.tiers.map((t) => ({
      badgeDefinitionId: defId,
      organizationId:    org.id,
      tierLevel:         t.level,
      name:              t.name,
      color:             t.color ?? TIER_COLOR[t.level] ?? "var(--badge-bronze)",
      thresholdValue:    String(t.threshold),
    }));
  });
  if (badgeTierRows.length > 0) {
    await db.insert(schema.badgeTiers).values(badgeTierRows).onConflictDoNothing();
  }
  console.log(`✅ Цол: ${BADGE_SEED.length} тодорхойлолт.`);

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
