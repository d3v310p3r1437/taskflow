import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

async function main() {
  const orgs = await db.select().from(schema.organizations);
  for (const org of orgs) {
    const orgRoles = await db.select({ name: schema.roles.name })
      .from(schema.roles)
      .where(eq(schema.roles.organizationId, org.id));
    const names = orgRoles.map(r => r.name);
    const hasOrgAdmin = names.includes("org-admin");
    const hasHr = names.includes("Хүний нөөцийн ажилтан");
    const flag = (!hasOrgAdmin || !hasHr) ? "⚠️  ДУТУУ" : "✅";
    console.log(`${flag}  ${org.name} (${org.id.slice(0, 8)})`);
    console.log(`       org-admin: ${hasOrgAdmin ? "✓" : "✗"}   HR: ${hasHr ? "✓" : "✗"}`);
    if (!hasOrgAdmin || !hasHr) console.log(`       Дүрүүд: ${names.join(", ") || "(байхгүй)"}`);
  }
  await client.end();
}
main().catch(e => { console.error(e); process.exit(1); });
