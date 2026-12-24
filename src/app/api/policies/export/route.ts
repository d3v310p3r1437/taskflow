import ExcelJS from "exceljs";
import { z } from "zod";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { ACK_STATUS_LABELS } from "@/lib/policies/ack-state";
import { getPolicyReport } from "@/lib/policies/core";
import { resolvePolicyAccess } from "@/lib/policies/scope";

const notFound = () => new Response("Олдсонгүй.", { status: 404 });
// Neutralize spreadsheet formula injection: a cell starting with = + - @ is a formula.
const guardCell = (v: string) => (/^[=+\-@]/.test(v) ? `'${v}` : v);

/** MP-18: who acknowledged, as xlsx — filtered exactly like /policies/[id]/report. */
export async function GET(req: Request) {
  try { await requireModule("policies"); } catch { return notFound(); }
  let userId: string;
  try { userId = (await requireSession()).user.id; } catch { return new Response("Зөвшөөрөлгүй", { status: 403 }); }
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!z.string().uuid().safeParse(id).success) return notFound();
  const orgId = await getSessionOrgId();
  const report = await getPolicyReport({ orgId, report: (await resolvePolicyAccess(userId, orgId)).report }, id);
  if (!report) return notFound();

  const wb = new ExcelJS.Workbook();
  wb.creator = "TaskFlow";
  const ws = wb.addWorksheet("Танилцсан байдал");
  ws.addRow([guardCell(`${report.code ? `${report.code} — ` : ""}${report.title}`)]).font = { bold: true, size: 12 };
  const head = ws.addRow(["№", "Ажилтан", "Нэгж", "Төлөв", "Танилцах хугацаа", "Танилцсан огноо", "Танилцсан хувилбар"]);
  head.font = { bold: true };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
  report.rows.forEach((r, i) => ws.addRow([i + 1, guardCell(r.name), guardCell(r.unit), ACK_STATUS_LABELS[r.status], r.dueDate ?? "", r.ackedAt ?? "", r.ackedVersionNo ?? ""]));
  [5, 30, 28, 18, 18, 20, 18].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.views = [{ state: "frozen", ySplit: 2 }];
  return new Response(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="policy-report.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
