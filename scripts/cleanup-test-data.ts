/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  TaskFlow — Production бэлтгэл: ТУРШИЛТЫН ӨГӨГДӨЛ ЦЭВЭРЛЭХ
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *  ⚠️  ЭНЭ БОЛ ЭРГЭЛТ БУЦАЛТГҮЙ УСТГАЛ. Ажиллуулахаас өмнө ЗААВАЛ backup ав.
 *
 *  Байгууллага, хэрэглэгч, эрх, бүтэц, HR профайл, тохиргоог ҮЛДЭЭНЭ.
 *  Гүйлгээний / туршилтын өгөгдлийг (tasks, meetings, quiz, survey, feed,
 *  chat, letters, files, kpi, okr, review360, notifications г.м) УСТГАНА.
 *
 *  Ажиллуулах:
 *    npx tsx scripts/cleanup-test-data.ts --dry-run     # юу устахыг харах (устгахгүй)
 *    npx tsx scripts/cleanup-test-data.ts               # readline баталгаажуулалттай
 *    npx tsx scripts/cleanup-test-data.ts --confirm     # асуулгагүй (CI/скрипт)
 *    npx tsx scripts/cleanup-test-data.ts --confirm --with-files  # файлыг мөн устгах
 *
 *  Аюулгүйн баталгаа (runtime):
 *    1. DB-гийн хүснэгт бүр KEEP эсвэл DELETE-д ангилагдсан байх ёстой.
 *       Ангилагдаагүй хүснэгт олдвол → ЗОГСОНО (шинэ модуль нэмэгдсэн бол хүн шалгана).
 *    2. ҮЛДЭЭХ хүснэгтээс УСТГАХ хүснэгт рүү заасан FK байвал → ЗОГСОНО
 *       (TRUNCATE CASCADE бодит өгөгдөл рүү халдах эрсдэлтэй тул).
 * ═══════════════════════════════════════════════════════════════════════════
 */
import "dotenv/config";
import postgres from "postgres";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { readdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

// ── CLI флагууд ─────────────────────────────────────────────────────────────
const DRY_RUN    = process.argv.includes("--dry-run");
const CONFIRM    = process.argv.includes("--confirm");
const WITH_FILES = process.argv.includes("--with-files");

// ── ҮЛДЭЭХ (37) — байгууллага/хэрэглэгч/эрх/бүтэц/HR/тохиргоо ────────────────
const KEEP_TABLES = [
  // Identity / Better-Auth
  "organizations", "users", "accounts", "sessions", "verifications",
  // RBAC
  "roles", "permissions", "role_permissions", "user_roles",
  // Байгууллагын бүтэц
  "unit_types", "org_units", "positions", "user_org_units",
  // HR профайл + бүх дэлгэрэнгүй
  "employee_profiles", "employee_education", "employee_trainings",
  "employee_competencies", "employee_languages", "employment_history",
  "employee_appointments", "employee_leaves", "employee_family",
  "employee_military", "employee_awards", "employee_legal_records",
  "employee_works", "employee_children",
  // Тохиргоо / reference
  "shift_types", "position_shift_types", "employee_shift_settings",
  "org_values", "review_competencies", "org_vision", "safety_briefings",
  "public_holidays", "leave_overlap_rules", "leave_conflict_pairs",
] as const;

// ── УСТГАХ (69) — гүйлгээний / туршилтын өгөгдөл ────────────────────────────
// Дараалал ХАМААРАЛГҮЙ: TRUNCATE ... CASCADE нэг мэдэгдэлд бүгдийг зэрэг цэвэрлэнэ.
const DELETE_TABLES = [
  // Tasks
  "tasks", "task_actions", "task_extension_requests",
  // Meetings
  "meetings", "meeting_assignments", "meeting_assignment_targets",
  // Announcements
  "announcements", "announcement_targets", "announcement_reads", "announcement_reactions",
  // Өдөр тутмын аюулгүй ажиллагааны баталгаажуулалт (агуулга=safety_briefings ҮЛДЭНЭ)
  "briefing_acknowledgments",
  // Ажлын хуваарь (shift_types/position_shift_types/employee_shift_settings ҮЛДЭНЭ)
  "schedule_entries", "monthly_schedules",
  // Гүйцэтгэлийн үнэлгээ
  "performance_evaluations",
  // Аудит
  "audit_logs",
  // Ээлжийн амралтын ХҮСЭЛТ (дүрэм: overlap/conflict/holidays ҮЛДЭНЭ)
  "annual_leave_requests",
  // Chat
  "conversations", "conversation_members", "chat_messages",
  "message_attachments", "message_reactions",
  // Letters
  "letters", "letter_recipients", "letter_attachments", "letter_replies",
  // File repository
  "folders", "folder_shares", "repository_files",
  // Service requests
  "service_requests", "service_request_attachments",
  // Feed (org_values ҮЛДЭНЭ)
  "feed_posts", "feed_post_media", "feed_reactions", "feed_comments",
  "kudos_recipients", "feed_polls", "feed_poll_options", "feed_poll_votes",
  // Quiz (бүгд)
  "quiz_categories", "quiz_questions", "quiz_answers", "quizzes",
  "quiz_composition", "quiz_targets", "quiz_attempts", "quiz_attempt_questions",
  "live_sessions", "live_session_questions", "live_participants", "live_answers",
  // Survey
  "surveys", "survey_questions", "survey_question_options",
  "survey_targets", "survey_responses", "survey_answers",
  // Review 360 (review_competencies ҮЛДЭНЭ)
  "review_cycles", "review_subjects", "review_assignments",
  "review_answers", "review_comments",
  // KPI
  "kpi_definitions", "kpi_values",
  // OKR
  "okr_cycles", "okr_objectives", "okr_key_results", "okr_checkins",
  // Бусад
  "notifications", "employee_change_requests",
] as const;

// ── --with-files үед цэвэрлэх байршлууд (агуулгыг устгана, хавтсыг үлдээнэ) ──
// avatar/logo байрлуулдаг хавтас ЭНД БАЙХГҮЙ — хэрэглэгч/байгууллагын зураг хамгаалагдана.
const UPLOAD_SUBDIRS = ["feed", "repository", "service-requests", "chat", "letters", "quiz"];
const UPLOAD_ROOT = path.join(process.cwd(), "private", "uploads");

// ─────────────────────────────────────────────────────────────────────────────

const q = (t: string) => `"${t}"`;

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("❌ DATABASE_URL тохируулаагүй байна (.env шалгана уу).");
    process.exit(1);
  }

  const sql = postgres(process.env.DATABASE_URL, { max: 1 });

  console.log("═".repeat(70));
  console.log("  TaskFlow — Туршилтын өгөгдөл цэвэрлэх");
  console.log("  Горим:", DRY_RUN ? "DRY-RUN (устгахгүй)" : "БОДИТ УСТГАЛ",
    WITH_FILES ? "+ файл цэвэрлэх" : "");
  console.log("═".repeat(70));

  try {
    const keepSet = new Set<string>(KEEP_TABLES);
    const deleteSet = new Set<string>(DELETE_TABLES);

    // ── Баталгаа 0: KEEP ба DELETE давхцахгүй ────────────────────────────────
    const overlap = [...deleteSet].filter((t) => keepSet.has(t));
    if (overlap.length) {
      throw new Error(`KEEP ба DELETE давхцаж байна: ${overlap.join(", ")}`);
    }

    // ── DB-гийн бодит хүснэгтийн жагсаалт ────────────────────────────────────
    const dbRows = await sql<{ table_name: string }[]>`
      SELECT c.relname AS table_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
    `;
    const dbTables = new Set(dbRows.map((r) => r.table_name));

    // ── Баталгаа 1: DB хүснэгт бүр ангилагдсан байх ёстой ────────────────────
    const unclassified = [...dbTables].filter((t) => !keepSet.has(t) && !deleteSet.has(t));
    if (unclassified.length) {
      throw new Error(
        `Ангилагдаагүй хүснэгт(үүд) олдлоо (KEEP/DELETE-д алга):\n  ${unclassified.join("\n  ")}\n` +
        `Шинэ модуль нэмэгдсэн байж магадгүй. Скриптийн жагсаалтыг шинэчилнэ үү.`
      );
    }

    // ── Баталгаа 2: ҮЛДЭЭХ → УСТГАХ FK байвал CASCADE эрсдэлтэй ──────────────
    const fkRows = await sql<{ child: string; parent: string; on_delete: string }[]>`
      SELECT tc.table_name AS child, ccu.table_name AS parent, rc.delete_rule AS on_delete
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
      JOIN information_schema.referential_constraints rc
        ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
    `;
    const risky = fkRows.filter((r) => keepSet.has(r.child) && deleteSet.has(r.parent));
    if (risky.length) {
      throw new Error(
        `CASCADE эрсдэл: ҮЛДЭЭХ хүснэгт УСТГАХ хүснэгт рүү FK-тэй байна:\n  ` +
        risky.map((r) => `${r.child} -> ${r.parent} [${r.on_delete}]`).join("\n  ")
      );
    }

    // ── Устгах хүснэгтүүдийн мөрийн тоо (УСТГАХЫН ӨМНӨ) ──────────────────────
    const missing = [...deleteSet].filter((t) => !dbTables.has(t));
    const targets = [...DELETE_TABLES].filter((t) => dbTables.has(t));
    if (missing.length) {
      console.warn("⚠️  DB-д олдоогүй (алгасна):", missing.join(", "), "\n");
    }

    console.log("Устгах хүснэгт бүрийн мөрийн тоо (одоогийн байдлаар):\n");
    let grandTotal = 0;
    const counts: Record<string, number> = {};
    for (const t of targets) {
      const [{ c }] = await sql<{ c: number }[]>`SELECT count(*)::int AS c FROM ${sql(t)}`;
      counts[t] = c;
      grandTotal += c;
      if (c > 0) console.log(`  ${t.padEnd(34)} ${c}`);
    }
    console.log("  " + "─".repeat(40));
    console.log(`  ${"НИЙТ устгагдах мөр".padEnd(34)} ${grandTotal}`);
    console.log(`  (${targets.length} хүснэгт цэвэрлэгдэнэ, ${KEEP_TABLES.length} хүснэгт үлдэнэ)\n`);

    // ── DRY RUN — энд зогсоно ────────────────────────────────────────────────
    if (DRY_RUN) {
      console.log("✅ DRY-RUN дууслаа. Ямар ч өгөгдөл устгасангүй.");
      if (WITH_FILES) await reportOrCleanFiles(false);
      else printFileReminder();
      return;
    }

    // ── Баталгаажуулалт ──────────────────────────────────────────────────────
    if (!CONFIRM) {
      const rl = createInterface({ input: stdin, output: stdout });
      const ans = await rl.question(
        `\n⚠️  БОДИТ УСТГАЛ. ${grandTotal} мөр эргэлт буцалтгүй устана. Үргэлжлүүлэх үү? (yes бичнэ үү): `
      );
      rl.close();
      if (ans.trim().toLowerCase() !== "yes") {
        console.log("\n🛑 Цуцаллаа. Ямар ч өгөгдөл устгасангүй.");
        return;
      }
    }

    // ── Транзакц: бүгд эсвэл юу ч биш ─────────────────────────────────────────
    // TRUNCATE ... RESTART IDENTITY CASCADE — эрэмбэ шаардлагагүй, sequence-ийг тэглэнэ.
    // CASCADE зөвхөн УСТГАХ багц дотор ажиллана (Баталгаа 2-оор нотлогдсон).
    const truncateSql = `TRUNCATE ${targets.map(q).join(", ")} RESTART IDENTITY CASCADE`;
    await sql.begin(async (tx) => {
      await tx.unsafe(truncateSql);
    });

    // ── УСТГАСНЫ ДАРААХ баталгаажуулалт ──────────────────────────────────────
    let remaining = 0;
    for (const t of targets) {
      const [{ c }] = await sql<{ c: number }[]>`SELECT count(*)::int AS c FROM ${sql(t)}`;
      remaining += c;
    }
    console.log(`\n✅ Устгал амжилттай. ${grandTotal} мөр устсан. Үлдэгдэл: ${remaining} (0 байх ёстой).`);
    if (remaining !== 0) {
      console.warn("⚠️  Устгалын дараа мөр үлдсэн байна — гараар шалгана уу.");
    }

    // ── Файл цэвэрлэх ─────────────────────────────────────────────────────────
    if (WITH_FILES) await reportOrCleanFiles(true);
    else printFileReminder();

  } finally {
    await sql.end();
  }
}

// ── Файл (uploads) цэвэрлэх / санамж ────────────────────────────────────────
function printFileReminder() {
  console.log("\n" + "─".repeat(70));
  console.log("📁 ФАЙЛЫН САНАМЖ (энэ скрипт файл устгаагүй):");
  console.log("   Дараах хавтас доторх туршилтын файлууд ГАР УТГААР эсвэл --with-files-ээр устгана:");
  for (const d of UPLOAD_SUBDIRS) {
    const p = path.join(UPLOAD_ROOT, d);
    if (existsSync(p)) console.log(`     • private/uploads/${d}/`);
  }
  console.log("   ⚠️  avatar/logo зэрэг хэрэглэгч/байгууллагын зургийг БҮҮ устга.");
  console.log("─".repeat(70));
}

async function reportOrCleanFiles(actuallyDelete: boolean) {
  console.log("\n" + "─".repeat(70));
  console.log(actuallyDelete ? "📁 Файл цэвэрлэж байна:" : "📁 Файл (DRY-RUN — устгахгүй):");
  for (const d of UPLOAD_SUBDIRS) {
    const dir = path.join(UPLOAD_ROOT, d);
    if (!existsSync(dir)) continue;
    let entries: string[] = [];
    try {
      entries = await readdir(dir);
    } catch {
      continue;
    }
    console.log(`   private/uploads/${d}/  — ${entries.length} зүйл`);
    if (actuallyDelete) {
      for (const name of entries) {
        await rm(path.join(dir, name), { recursive: true, force: true });
      }
    }
  }
  console.log("─".repeat(70));
}

main().catch((err) => {
  console.error("\n❌ АЛДАА:", err instanceof Error ? err.message : err);
  process.exit(1);
});
