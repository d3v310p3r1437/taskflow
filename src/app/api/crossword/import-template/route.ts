import ExcelJS from "exceljs";
import { requirePermission } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";

// Neutralize spreadsheet formula injection: a cell starting with = + - @ is a formula.
function guardCell(value: string | null | undefined): string {
  if (!value) return "";
  const s = String(value);
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
}

export async function GET() {
  const session = await requirePermission("crossword:manage").catch(() => null);
  if (!session) return new Response("Зөвшөөрөлгүй", { status: 403 });

  // RM-23: module switched off for this organization → behaves as if the route does not exist.
  try { await requireModule("crossword"); } catch { return new Response("Олдсонгүй.", { status: 404 }); }

  const wb = new ExcelJS.Workbook();
  wb.creator = "TaskFlow";

  // ── Sheet 1: Асуулт (data + examples) ────────────────────────────
  const ws = wb.addWorksheet("Асуулт");
  ws.columns = [
    { header: "Асуулт",  key: "question", width: 50 },
    { header: "Хариулт", key: "answer",   width: 30 },
  ];
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };

  const examples = [
    { question: "Монгол улсын нийслэл", answer: "Улаанбаатар" },
    { question: "Монгол улсын нийслэлийн бүтэн нэр", answer: "Улаанбаатар хот" },
    { question: "Нар мандах зүг", answer: "Зүүн" },
  ];
  for (const e of examples) {
    ws.addRow({ question: guardCell(e.question), answer: guardCell(e.answer) });
  }
  ws.getColumn("question").alignment = { wrapText: true, vertical: "top" };

  // ── Sheet 2: Заавар ──────────────────────────────────────────────
  const guide = wb.addWorksheet("Заавар");
  guide.columns = [{ width: 90 }];
  const lines = [
    "БӨГЛӨХ ЗААВАР",
    "",
    "• Мөр бүр = нэг асуулт. Эхний мөр (толгой)-г бүү устга.",
    "• Асуулт — ЗААВАЛ, хоосон биш.",
    "• Хариулт — ЗААВАЛ. Зөвхөн кирилл үсгээс бүрдэнэ (тоо, тэмдэгт зөвшөөрөгдөхгүй).",
    "   Олон үгтэй хариулт зөвшөөрөгдөнө (ж: \"Улаанбаатар хот\") — зай, зураас хэрэглэж болно.",
    "   Хариулт хамгийн багадаа 2 үсэгтэй байх ёстой.",
    "• Нэг удаад хамгийн ихдээ 500 мөр, файлын хэмжээ 10MB.",
    "",
    "Импортлохын өмнө урьдчилан харах цонхонд зөв ба алдаатай мөрүүд харагдана.",
    "Зөв мөрүүд оруулагдаж, алдаатай мөрийг засаад дахин импортлож болно.",
  ];
  for (const l of lines) {
    const r = guide.addRow([l]);
    if (l === "БӨГЛӨХ ЗААВАР") r.font = { bold: true, size: 13 };
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Response(buffer, {
    headers: {
      "Content-Type":        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="crossword-import-template.xlsx"`,
      "Cache-Control":       "no-store",
    },
  });
}
