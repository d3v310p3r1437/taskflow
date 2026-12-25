import ExcelJS from "exceljs";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { HSE_ACTION_STATUS_LABELS, HSE_KIND_LABELS, HSE_REPORT_STATUS_LABELS, HSE_SEVERITY_LABELS } from "@/db/schema/safety";
import { parseReportQuery } from "@/lib/petitions/report-query";
import { getSafetySummary } from "@/lib/safety/core";
import { getInspectionSummary } from "@/lib/safety/inspections";
import { resolveSafetyAccess } from "@/lib/safety/scope";

const notFound = () => new Response("Олдсонгүй.", { status: 404 });
// Neutralize spreadsheet formula injection: a cell starting with = + - @ is a formula.
const guardCell = (v: string | null) => (v && /^[=+\-@]/.test(v) ? `'${v}` : v ?? "");

/** MP-22: summary as xlsx — the same rows as /safety/report, without reporters, descriptions and health data. */
export async function GET(req: Request) {
  try { await requireModule("safety"); } catch { return notFound(); }
  let userId: string;
  try { userId = (await requireSession()).user.id; } catch { return new Response("Зөвшөөрөлгүй", { status: 403 }); }
  const orgId = await getSessionOrgId();
  const q = new URL(req.url).searchParams;
  const { from, to } = parseReportQuery({ year: q.get("year"), quarter: q.get("quarter") });
  const who = { orgId, userId, access: await resolveSafetyAccess(userId, orgId), from, to };
  const s = await getSafetySummary(who);
  if (!s) return notFound();
  const ins = await getInspectionSummary(who);

  const wb = new ExcelJS.Workbook();
  wb.creator = "TaskFlow";
  const sheet = (name: string, columns: [string, number][], rows: (string | number)[][]) => {
    const ws = wb.addWorksheet(name);
    const head = ws.addRow(columns.map(([c]) => c));
    head.font = { bold: true };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
    ws.addRows(rows);
    columns.forEach(([, w], i) => { ws.getColumn(i + 1).width = w; });
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };
  sheet("Нэгтгэл", [["Бүлэг", 14], ["Нэр", 32], ["Нийт", 10], ["Нээлттэй", 12], ["Хаагдсан", 12], ["Осол, хурц хордлого", 20], ["Өндөр, маш өндөр эрсдэлтэй", 26], ["Үндэслэлгүй", 14]],
    [["Нийт", `${from} – ${to}`, s.totals] as const, ...s.groups.flatMap((g) => g.rows.map((r) => [g.title, r.label, r] as const))]
      .map(([g, l, t]) => [g, guardCell(l), t.total, t.active, t.closed, t.accidents, t.serious, t.rejected]));
  sheet("Мэдээлэл", [["Дугаар", 16], ["Төрөл", 28], ["Эрсдэлийн түвшин", 18], ["Нэгж", 28], ["Газар", 36], ["Болсон", 14], ["Төлөв", 30], ["Хаасан", 18]],
    s.reports.map((r) => [r.number, HSE_KIND_LABELS[r.kind], HSE_SEVERITY_LABELS[r.severity], guardCell(r.unit), guardCell(r.location), r.occurredOn, HSE_REPORT_STATUS_LABELS[r.status], r.closedAt ?? ""]));
  sheet("Залруулах арга хэмжээ", [["Дугаар", 16], ["Залруулах арга хэмжээ", 48], ["Хариуцагч", 28], ["Хугацаа", 14], ["Төлөв", 16], ["Хэтэрсэн", 12], ["Хийсэн", 18]],
    s.actionRows.map((a) => [a.number, guardCell(a.title), guardCell(a.assignee), a.dueDate, HSE_ACTION_STATUS_LABELS[a.status], a.overdue ? "Тийм" : "", a.doneAt ?? ""]));
  sheet("Үзлэг", [["Огноо", 14], ["Хяналтын хуудас", 36], ["Нэгж", 28], ["Газар", 36], ["Үзлэг хийсэн", 28], ["Биелэлт, %", 12], ["Тийм", 10], ["Үгүй", 10], ["Хамаарахгүй", 14], ["Арга хэмжээгүй зөрчил", 22]],
    ins.rows.map((r) => [r.inspectedOn, guardCell(r.title), guardCell(r.unit), guardCell(r.location), guardCell(r.inspector), r.score.percent ?? "", r.score.yes, r.score.no, r.score.na, r.unhandled]));
  return new Response(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="safety-${from}-${to}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
