import ExcelJS from "exceljs";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { PETITION_KIND_LABELS, PETITION_STATUS_LABELS } from "@/db/schema/petitions";
import { getPetitionReport } from "@/lib/petitions/core";
import { parseReportQuery } from "@/lib/petitions/report-query";
import type { ReportTotals } from "@/lib/petitions/report";
import { resolvePetitionAccess } from "@/lib/petitions/scope";

const notFound = () => new Response("Олдсонгүй.", { status: 404 });
// Neutralize spreadsheet formula injection: a cell starting with = + - @ is a formula.
const guardCell = (v: string | null) => (v && /^[=+\-@]/.test(v) ? `'${v}` : v ?? "");
const figures = (t: ReportTotals) => [t.total, t.open, t.overdue, t.answered, t.rejected, t.onTimePercent ?? "", t.averageDays ?? ""];

/** MP-19: report as xlsx — the same rows as /petitions/report, without subject, text and citizen data. */
export async function GET(req: Request) {
  try { await requireModule("petitions"); } catch { return notFound(); }
  let userId: string;
  try { userId = (await requireSession()).user.id; } catch { return new Response("Зөвшөөрөлгүй", { status: 403 }); }
  const orgId = await getSessionOrgId();
  const q = new URL(req.url).searchParams;
  const { from, to } = parseReportQuery({ year: q.get("year"), quarter: q.get("quarter") });
  const report = await getPetitionReport({ orgId, userId, access: await resolvePetitionAccess(userId, orgId), from, to });
  if (!report) return notFound();

  const wb = new ExcelJS.Workbook();
  wb.creator = "TaskFlow";
  const header = (ws: ExcelJS.Worksheet, cells: string[]) => {
    const row = ws.addRow(cells);
    row.font = { bold: true };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
  };
  const sum = wb.addWorksheet("Нэгтгэл");
  sum.addRow([`Өргөдөл, гомдлын тайлан ${from} – ${to}`]).font = { bold: true, size: 12 };
  const columns = ["Нийт", "Шийдвэрлэж буй", "Хугацаа хэтэрсэн", "Хариу өгсөн", "Хамаарахгүй", "Хугацаандаа (%)", "Дундаж хоног"];
  header(sum, ["Бүгд", ...columns]);
  sum.addRow(["Нийт дүн", ...figures(report.totals)]);
  for (const g of report.groups) {
    sum.addRow([]);
    header(sum, [g.title, ...columns]);
    for (const r of g.rows) sum.addRow([guardCell(r.label), ...figures(r)]);
  }
  sum.getColumn(1).width = 36;
  for (let c = 2; c <= 8; c++) sum.getColumn(c).width = 18;

  const list = wb.addWorksheet("Жагсаалт");
  header(list, ["Дугаар", "Төрөл", "Сэдэв", "Нэгж", "Хариуцагч", "Ирсэн", "Хугацаа", "Төлөв", "Хариу өгсөн"]);
  for (const r of report.items) {
    list.addRow([r.number, PETITION_KIND_LABELS[r.kind], guardCell(r.topic), guardCell(r.unit), guardCell(r.assignee), r.receivedAt, r.dueDate, PETITION_STATUS_LABELS[r.status], r.answeredAt ?? ""]);
  }
  [16, 14, 28, 28, 28, 14, 14, 18, 18].forEach((w, i) => { list.getColumn(i + 1).width = w; });
  list.views = [{ state: "frozen", ySplit: 1 }];
  return new Response(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="petitions-${from}-${to}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
