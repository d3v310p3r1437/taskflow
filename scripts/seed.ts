import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { hashPassword } from "@better-auth/utils/password";
import * as schema from "../src/db/schema";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

async function seed() {
  console.log("🌱 Seed эхэлж байна...");

  // Өмнөх өгөгдлийг цэвэрлэх
  await db.delete(schema.accounts);
  await db.delete(schema.sessions);
  await db.delete(schema.users);
  await db.delete(schema.userRoles);
  await db.delete(schema.rolePermissions);
  await db.delete(schema.roles);
  await db.delete(schema.userOrgUnits);
  await db.delete(schema.positions);
  await db.delete(schema.orgUnits);
  await db.delete(schema.organizations);
  console.log("🗑️  Хуучин өгөгдөл устгагдлаа.");

  // 1. Байгууллага үүсгэх
  const [org] = await db
    .insert(schema.organizations)
    .values({
      name: "TaskFlow Demo",
      slug: "taskflow-demo",
      brandColor: "#6366f1",
    })
    .returning();
  console.log("✅ Байгууллага:", org.name);

  // 2. Нууц үг hash (Better-Auth-ийн Scrypt)
  const password = "Admin1234!";
  const hashed = await hashPassword(password);

  // 3. Хэрэглэгч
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

  // 4. Better-Auth account бичлэг (id нь text тул crypto.randomUUID ашиглана)
  const { randomUUID } = await import("crypto");
  await db.insert(schema.accounts).values({
    id: randomUUID(),
    userId: user.id,
    accountId: user.id,
    providerId: "credential",
    password: hashed,
  });
  console.log("✅ Account бичлэг.");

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
