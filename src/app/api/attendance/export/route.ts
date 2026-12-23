import ExcelJS from "exceljs";
import { requireAnyPermission, requireSession, getSessionOrgId } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { resolveAttendanceScope, isAttendanceManager } from "@/lib/attendance/scope";
import { getTimesheetCore } from "@/lib/attendance/timesheet-load";
import { DAY_CODES, TIMESHEET_LEGEND } from "@/lib/attendance/timesheet";
import { timesheetQuerySchema } from "@/lib/validators/attendance";

// Neutralize spreadsheet formula injection: a cell starting with = + - @ is a formula.
function guardCell(value: string | null | undefined): string {
  if (!value) return "";
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

/** MP-01: monthly timesheet as xlsx — scope-filtered exactly like /attendance/report. */
export async function GET(req: Request) {
  // RM-23: module switched off → the route does not exist.
  try { await requireModule("attendance"); } catch { return new Response("Олдсонгүй.", { status: 404 }); }

  try { await requireSession(); } catch { return new Response("Зөвшөөрөлгүй", { status: 403 }); }
  const allowed = await requireAnyPermission(["attendance:manage", "attendance:manage:unit"]).catch(() => null);
  if (!allowed) return new Response("Зөвшөөрөлгүй", { status: 403 });

  const url = new URL(req.url);
  const parsed = timesheetQuerySchema.safeParse({ month: url.searchParams.get("month") ?? "", unitId: url.searchParams.get("unit") ?? undefined });
  if (!parsed.success) return new Response(parsed.error.issues[0]?.message ?? "Буруу параметр.", { status: 400 });

  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const scope = await resolveAttendanceScope(session.user.id, orgId);
  if (!isAttendanceManager(scope)) return new Response("Зөвшөөрөлгүй", { status: 403 });

  const sheet = await getTimesheetCore({ orgId, scope, month: parsed.data.month, unitId: parsed.data.unitId });

  const wb = new ExcelJS.Workbook();
  wb.creator = "TaskFlow";
  const ws = wb.addWorksheet(`Табель ${sheet.month}`);
  const head = [
    "№", "Ажилтан", "Нэгж",
    ...sheet.dates.map((d) => String(Number(d.slice(8)))),
    "Ажлын өдөр", "Ирсэн", "Хоцорсон өдөр", "Хоцролт (мин)", "Тасалсан", "Чөлөөтэй", "Томилолттой", "Ажилласан (цаг)", "Илүү цаг",
  ];
  ws.addRow(head);
  const hr = ws.getRow(1);
  hr.font = { bold: true };
  hr.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
  hr.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  sheet.rows.forEach((r, i) => {
    ws.addRow([
      i + 1, guardCell(r.name), guardCell(r.unit),
      ...sheet.dates.map((_, k) => (r.days[k] ? DAY_CODES[r.days[k].status] : "")),
      r.totals.workDays, r.totals.present, r.totals.lateCount, r.totals.lateMin, r.totals.absent, r.totals.leave, r.totals.trip,
      r.totals.workedHours, r.totals.overtimeHours,
    ]);
  });
  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 26;
  ws.getColumn(3).width = 22;
  for (let c = 4; c < 4 + sheet.dates.length; c++) {
    ws.getColumn(c).width = 4;
    ws.getColumn(c).alignment = { horizontal: "center" };
  }
  for (let c = 4 + sheet.dates.length; c <= head.length; c++) ws.getColumn(c).width = 12;
  ws.views = [{ state: "frozen", xSplit: 3, ySplit: 1 }];

  const legend = wb.addWorksheet("Тэмдэглэгээ");
  legend.columns = [{ header: "Тэмдэг", width: 10 }, { header: "Утга", width: 50 }];
  legend.getRow(1).font = { bold: true };
  for (const l of TIMESHEET_LEGEND) legend.addRow([l.code, l.label]);

  const buffer = await wb.xlsx.writeBuffer();
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="attendance-${sheet.month}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
