/**
 * ⚠️  ЭРГЭЛТ БУЦАЛТГҮЙ УСТГАЛ — Үгийн сүлжээний ТОХИОЛДЛЫН өгөгдөл цэвэрлэх.
 *
 * ЗОРИЛГО: одоо байгаа БҮХ crossword (тор) болон холбогдох оролдлого/хариулт/
 * байрлал/бүртгэлийг устгана.
 *
 * 🟢 АСУУЛТЫН САН ХЭВЭЭР ҮЛДЭНЭ — crossword_questions (500 асуулт)
 *    ЭНЭ СКРИПТ ЭНЭ ХҮСНЭГТИЙГ ОГТ ХӨНДӨХГҮЙ (доор import ч хийгээгүй).
 *
 * Ашиглах:
 *   npx tsx scripts/cleanup-crossword-instances.ts --dry-run   # юу ч устгахгүй, зөвхөн тоо харуулна
 *   npx tsx scripts/cleanup-crossword-instances.ts             # readline-аар "yes" асууна
 *   npx tsx scripts/cleanup-crossword-instances.ts --confirm   # асуухгүй шууд устгана (болгоомжтой)
 *
 * FK ДАРААЛАЛ (child → parent) — cascade байгаа ч ГАРААР тод дараалуулж, тайлагнана.
 * ⚠️ crossword_answers.placement_id → crossword_placements бол RESTRICT (cascade БИШ)
 *    тул crossword_answers-ыг crossword_placements-аас ӨМНӨ заавал устгана, эс бол
 *    Postgres FK зөрчлийн алдаа өгнө:
 *   crossword_answers → crossword_attempts → crossword_placements
 *   → crossword_targets → crossword_participants → crosswords
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import {
  // ── УСТГАХ хүснэгтүүд (тохиолдлын өгөгдөл) ──
  crosswordAnswers,
  crosswordAttempts,
  crosswordPlacements,
  crosswordTargets,
  crosswordParticipants,
  crosswords,
  // ⛔ crosswordQuestions-ийг ЗОРИУДААР import хийхгүй —
  //    асуултын сан хэвээр үлдэнэ, энэ скрипт хүрэхгүй.
} from "../src/db/schema";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema: { crosswordAnswers, crosswordAttempts, crosswordPlacements, crosswordTargets, crosswordParticipants, crosswords } });

// Устгах дараалал (child → parent). Тоолох болон устгахад ЭНЭ ЖАГСААЛТЫГ ашиглана.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const DELETE_ORDER: { name: string; table: any }[] = [
  { name: "crossword_answers",      table: crosswordAnswers },
  { name: "crossword_attempts",     table: crosswordAttempts },
  { name: "crossword_placements",   table: crosswordPlacements },
  { name: "crossword_targets",      table: crosswordTargets },
  { name: "crossword_participants", table: crosswordParticipants },
  { name: "crosswords",             table: crosswords },
];

// ЗӨВХӨН МЭДЭЭЛЛИЙН ЗОРИУЛАЛТААР — устгагдахгүй, хамгаалагдсан хүснэгт.
const KEPT_TABLES = ["crossword_questions"];

async function countRows(table: unknown): Promise<number> {
  const [row] = await db
    .select({ c: sql<number>`count(*)::int` })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .from(table as any);
  return row?.c ?? 0;
}

function printCountsTable(counts: Record<string, number>) {
  const width = Math.max(...DELETE_ORDER.map((d) => d.name.length));
  let total = 0;
  for (const { name } of DELETE_ORDER) {
    const c = counts[name] ?? 0;
    total += c;
    console.log(`   ${name.padEnd(width)}  ${String(c).padStart(8)}`);
  }
  console.log(`   ${"—".repeat(width + 10)}`);
  console.log(`   ${"НИЙТ".padEnd(width)}  ${String(total).padStart(8)}`);
  return total;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const confirmFlag = args.has("--confirm");

  console.log("\n⚠️  Үгийн сүлжээний ТОХИОЛДЛЫН өгөгдөл цэвэрлэх");
  console.log("🟢 Асуултын сан (crossword_questions) ХЭВЭЭР ҮЛДЭНЭ.\n");

  // ── 1. Одоогийн мөрийн тоо (устгахаас ӨМНӨ) ──
  console.log("Одоогийн мөрийн тоо (устгагдах хүснэгтүүд):");
  const counts: Record<string, number> = {};
  for (const { name, table } of DELETE_ORDER) {
    counts[name] = await countRows(table);
  }
  const total = printCountsTable(counts);
  console.log(`\n🟢 Хамгаалагдсан (хөндөхгүй): ${KEPT_TABLES.join(", ")}\n`);

  if (total === 0) {
    console.log("ℹ️  Устгах өгөгдөл алга. Дуусав.");
    await client.end();
    return;
  }

  // ── 2. Dry-run бол энд зогсоно — юу ч устгахгүй ──
  if (dryRun) {
    console.log("🔍 --dry-run: юу ч устгасангүй. Бодитоор устгахдаа --dry-run-гүйгээр ажиллуулна уу.");
    await client.end();
    return;
  }

  // ── 3. Баталгаажуулалт (--confirm флаг эсвэл readline "yes") ──
  if (!confirmFlag) {
    const rl = readline.createInterface({ input, output });
    const answer = await rl.question(
      `\n🔴 БОДИТ УСТГАЛ — ${total} мөр эргэлт буцалтгүй устгагдана. Үргэлжлүүлэх үү? (yes бичнэ үү): `,
    );
    rl.close();
    if (answer.trim().toLowerCase() !== "yes") {
      console.log("❌ Цуцлагдлаа. Юу ч устгасангүй.");
      await client.end();
      return;
    }
  }

  // ── 4. Транзакц — БҮГД эсвэл ЮУ Ч БИШ. FK дараалал (child → parent). ──
  console.log("\n🗑️  Устгаж байна (транзакц)...");
  const deleted: Record<string, number> = {};
  await db.transaction(async (tx) => {
    for (const { name, table } of DELETE_ORDER) {
      // .returning({ id }) → устгасан мөрийн бодит тоог авна (бүх хүснэгт uuid id PK-тэй).
      const rows = await tx.delete(table).returning({ id: table.id });
      deleted[name] = rows.length;
    }
    // ⛔ ЭНД crossword_questions-д ЯМАР Ч delete БАЙХГҮЙ — санг хамгаална.
  });

  // ── 5. Устгасны дараах тайлан ──
  console.log("\n✅ Устгал амжилттай. Устгасан мөрийн тоо:");
  const width = Math.max(...DELETE_ORDER.map((d) => d.name.length));
  let totalDeleted = 0;
  for (const { name } of DELETE_ORDER) {
    const c = deleted[name] ?? 0;
    totalDeleted += c;
    console.log(`   ${name.padEnd(width)}  ${String(c).padStart(8)}`);
  }
  console.log(`   ${"—".repeat(width + 10)}`);
  console.log(`   ${"НИЙТ".padEnd(width)}  ${String(totalDeleted).padStart(8)}`);
  console.log(`\n🟢 Асуултын сан хэвээр: ${KEPT_TABLES.join(", ")}`);
  console.log("ℹ️  Санамж: notifications / feed_posts дэх crossword-той хуучин холбоос үлдэж болзошгүй");
  console.log("   (FK биш тул алдаа өгөхгүй, зөвхөн даран орвол \"олдсонгүй\" харагдана).");

  await client.end();
}

main().catch((err) => {
  console.error("Устгалын алдаа:", err);
  process.exit(1);
});
