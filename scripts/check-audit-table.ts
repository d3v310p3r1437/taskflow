import "dotenv/config";
import postgres from "postgres";

const client = postgres(process.env.DATABASE_URL!);

async function main() {
  const cols = await client`
    SELECT column_name, data_type, is_nullable
    FROM information_schema.columns
    WHERE table_name = 'audit_logs'
    ORDER BY ordinal_position
  `;
  if (cols.length === 0) {
    console.log("❌ audit_logs хүснэгт байхгүй!");
  } else {
    console.log("audit_logs баганууд:");
    cols.forEach((c) => console.log(`  ${c.column_name}  (${c.data_type}, nullable=${c.is_nullable})`));
  }
  await client.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
