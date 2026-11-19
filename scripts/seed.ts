import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { eq, and, isNull } from "drizzle-orm";
import { hashPassword } from "@better-auth/utils/password";
import * as schema from "../src/db/schema";
import { getDefaultUnitTypeValues } from "../src/lib/unit-types-defaults";
import { BADGE_SEED, TIER_COLOR } from "../src/lib/badges/seed-data";
import { QUIZ_TAKER_ROLE_NAME } from "../src/lib/quiz-taker-guard";
import { DEFAULT_ROLES, HR_ROLE_NAME, ORG_ADMIN_ROLE_NAME, PERMISSIONS } from "../src/lib/rbac/catalog";
import { applyRbacSync, isEmptyPlan, planRbacSync } from "./lib/rbac-sync";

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

  // Catalog sync first (scripts/lib/rbac-sync.ts) so its one-off transition grants run in the
  // same pass that creates a key; the steps below are then no-ops for permissions.
  // default roles in every org (incl. «Ажилтан»), super-admin keys, retired keys
  const rbacPlan = await planRbacSync(client);
  if (!isEmptyPlan(rbacPlan)) {
    await applyRbacSync(client, rbacPlan);
    console.log("✅ Эрхийн каталог синк хийгдлээ.");
  }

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

  // Single source: src/lib/rbac/catalog.ts (phase 4.1)
  const permDefs = PERMISSIONS.map(({ key, description }) => ({ key, description }));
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
  const roleKeys = (name: string) => DEFAULT_ROLES.find((r) => r.name === name)!.keys;
  const orgAdminKeys = roleKeys(ORG_ADMIN_ROLE_NAME);
  const hrKeys = roleKeys(HR_ROLE_NAME);
  const quizTakerKeys = roleKeys(QUIZ_TAKER_ROLE_NAME);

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
