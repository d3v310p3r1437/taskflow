import ExcelJS from "exceljs";
import { eq, asc } from "drizzle-orm";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { db } from "@/db";
import { quizCategories } from "@/db/schema/quiz";
import { requireModule } from "@/lib/modules/state";

// Neutralize spreadsheet formula injection: a cell starting with = + - @ is a formula.
function guardCell(value: string | null | undefined): string {
  if (!value) return "";
  const s = String(value);
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
}

export async function GET() {
  const session = await requirePermission("quiz:manage").catch(() => null);
  if (!session) return new Response("Зөвшөөрөлгүй", { status: 403 });

  // RM-23: module switched off for this organization → behaves as if the route does not exist.
  try { await requireModule("quiz"); } catch { return new Response("Олдсонгүй.", { status: 404 }); }

  const orgId = await getSessionOrgId();

  const cats = await db
    .select({ name: quizCategories.name })
    .from(quizCategories)
    .where(eq(quizCategories.organizationId, orgId))
    .orderBy(asc(quizCategories.sortOrder), asc(quizCategories.name));

  const wb = new ExcelJS.Workbook();
  wb.creator = "TaskFlow";

  // ── Sheet 1: Асуулт (data + examples) ────────────────────────────
  const ws = wb.addWorksheet("Асуулт");
  ws.columns = [
    { header: "Ангилал",   key: "category",    width: 22 },
    { header: "Асуулт",    key: "text",        width: 44 },
    { header: "Хүндрэл",   key: "difficulty",  width: 12 },
    { header: "Тайлбар",   key: "explanation", width: 34 },
    { header: "Хариулт1",  key: "a1",          width: 20 },
    { header: "Хариулт2",  key: "a2",          width: 20 },
    { header: "Хариулт3",  key: "a3",          width: 20 },
    { header: "Хариулт4",  key: "a4",          width: 20 },
    { header: "Хариулт5",  key: "a5",          width: 20 },
    { header: "Хариулт6",  key: "a6",          width: 20 },
    { header: "Зөв дугаар", key: "correct",    width: 12 },
  ];
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };

  const examples = [
    {
      category: "Хөдөлмөрийн аюулгүй байдал",
      text: "Ажлын байрны галын аюулгүй байдлын үндсэн шаардлага юу вэ?",
      difficulty: "амархан",
      explanation: "Гарц чөлөөтэй, гал унтраагуур бэлэн байх.",
      a1: "Яаралтай гарц чөлөөтэй байх", a2: "Гарцыг хаах",
      a3: "Гал унтраагуур байхгүй байх", a4: "", a5: "", a6: "",
      correct: 1,
    },
    {
      category: "Хөдөлмөрийн аюулгүй байдал",
      text: "Хамгаалах хэрэгслийг хэзээ хэрэглэх ёстой вэ?",
      difficulty: "дунд",
      explanation: "Эрсдэлтэй бүх ажлын үед.",
      a1: "Зөвхөн шалгалтын үед", a2: "Эрсдэлтэй ажлын үед үргэлж",
      a3: "Хэзээ ч биш", a4: "Зөвхөн шөнө", a5: "", a6: "",
      correct: 2,
    },
    {
      category: "Ёс зүй",
      text: "Байгууллагын нууцлалтай мэдээллийг хэрхэн хамгаалах вэ?",
      difficulty: "хэцүү",
      explanation: "Зөвшөөрөлгүй этгээдэд задруулахгүй байх.",
      a1: "Найздаа хэлэх", a2: "Олон нийтэд түгээх",
      a3: "Зөвшөөрөлгүй этгээдэд задруулахгүй байх", a4: "Хэвлэлд өгөх",
      a5: "", a6: "", correct: 3,
    },
  ];
  for (const e of examples) {
    ws.addRow({
      category:    guardCell(e.category),
      text:        guardCell(e.text),
      difficulty:  e.difficulty,
      explanation: guardCell(e.explanation),
      a1: guardCell(e.a1), a2: guardCell(e.a2), a3: guardCell(e.a3),
      a4: guardCell(e.a4), a5: guardCell(e.a5), a6: guardCell(e.a6),
      correct: e.correct,
    });
  }
  ws.getColumn("text").alignment = { wrapText: true, vertical: "top" };
  ws.getColumn("explanation").alignment = { wrapText: true, vertical: "top" };

  // ── Sheet 2: Заавар ──────────────────────────────────────────────
  const guide = wb.addWorksheet("Заавар");
  guide.columns = [{ width: 90 }];
  const lines = [
    "БӨГЛӨХ ЗААВАР",
    "",
    "• Мөр бүр = нэг асуулт. Эхний мөр (толгой)-г бүү устга.",
    "• Ангилал — ЗААВАЛ. Одоо байгаа ангиллын нэрийг \"Ангилал\" хуудаснаас хараарай.",
    "   Байхгүй ангиллыг импортын цонхон дахь \"Байхгүй ангиллыг автоматаар үүсгэх\" сонголтоор нэмж болно.",
    "• Асуулт — ЗААВАЛ, хоосон биш.",
    "• Хүндрэл — амархан / дунд / хэцүү (эсвэл easy / medium / hard).",
    "   Оноо автоматаар: амархан=1, дунд=2, хэцүү=3 (Excel-д оноо бичих шаардлагагүй).",
    "• Тайлбар — сонголтоор (зөв хариултын тайлбар).",
    "• Хариулт1–Хариулт6 — 2-оос 6 хүртэл хариулт бөглөнө.",
    "   Хоосон баганыг алгасаж болно (ж: Хариулт1, Хариулт3-г бөглөж Хариулт2-г хоосон орхивол болно).",
    "• Зөв дугаар — 1–6. Бөглөсөн хариултын БАГАНЫН дугаарыг заана (ж: 2 = Хариулт2 зөв).",
    "   Заасан дугаар хоосон багана байвал тухайн мөр алдаатай гэж тооцогдоно.",
    "• Нэг удаад хамгийн ихдээ 500 мөр, файлын хэмжээ 10MB.",
    "• Зураг импортлохгүй (зөвхөн текст).",
    "",
    "Импортлохын өмнө урьдчилан харах цонхонд зөв ба алдаатай мөрүүд харагдана.",
    "Зөв мөрүүд оруулагдаж, алдаатай мөрийг засаад дахин импортлож болно.",
  ];
  for (const l of lines) {
    const r = guide.addRow([l]);
    if (l === "БӨГЛӨХ ЗААВАР") r.font = { bold: true, size: 13 };
  }

  // ── Sheet 3: Ангилал (existing category names) ───────────────────
  const catSheet = wb.addWorksheet("Ангилал");
  catSheet.columns = [{ header: "Одоо байгаа ангилал", key: "name", width: 40 }];
  const catHead = catSheet.getRow(1);
  catHead.font = { bold: true };
  catHead.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
  if (cats.length === 0) {
    catSheet.addRow(["(Ангилал бүртгэгдээгүй байна)"]);
  } else {
    for (const c of cats) catSheet.addRow([guardCell(c.name)]);
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Response(buffer, {
    headers: {
      "Content-Type":        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="quiz-import-template.xlsx"`,
      "Cache-Control":       "no-store",
    },
  });
}
