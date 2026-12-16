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
  const session = await requirePermission("wordsearch:manage").catch(() => null);
  if (!session) return new Response("Зөвшөөрөлгүй", { status: 403 });

  // RM-23: module switched off for this organization → behaves as if the route does not exist.
  try { await requireModule("wordsearch"); } catch { return new Response("Олдсонгүй.", { status: 404 }); }

  const wb = new ExcelJS.Workbook();
  wb.creator = "TaskFlow";

  // ── Sheet 1: Үг (data + examples) ──────────────────────────────
  const ws = wb.addWorksheet("Үг");
  ws.columns = [
    { header: "Ангилал", key: "category", width: 25 },
    { header: "Хэл",     key: "language", width: 12 },
    { header: "Үг",      key: "word",     width: 30 },
  ];
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };

  const examples = [
    { category: "Нийслэл",  language: "mn", word: "Улаанбаатар" },
    { category: "Нийслэл",  language: "en", word: "London" },
    { category: "Ан амьтан", language: "mn", word: "Ирвэс" },
  ];
  for (const e of examples) {
    ws.addRow({ category: guardCell(e.category), language: e.language, word: guardCell(e.word) });
  }

  // ── Sheet 2: Заавар ──────────────────────────────────────────────
  const guide = wb.addWorksheet("Заавар");
  guide.columns = [{ width: 90 }];
  const lines = [
    "БӨГЛӨХ ЗААВАР",
    "",
    "• Мөр бүр = нэг үг. Эхний мөр (толгой)-г бүү устга.",
    "• Ангилал — ЗААВАЛ, хоосон биш (жишээ: \"Нийслэл\").",
    "• Хэл — ЗААВАЛ. \"mn\" эсвэл \"Монгол\", эсвэл \"en\" эсвэл \"Англи\".",
    "• Үг — ЗААВАЛ. Хэлээс хамааран зөвхөн кирилл (mn) эсвэл латин (en) үсгээс",
    "   бүрдэнэ (тоо, тэмдэгт зөвшөөрөгдөхгүй). Хамгийн багадаа 2 үсэгтэй байх ёстой.",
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
      "Content-Disposition": `attachment; filename="wordsearch-import-template.xlsx"`,
      "Cache-Control":       "no-store",
    },
  });
}
