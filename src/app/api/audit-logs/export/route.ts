import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";
import { withOrgOrSystem } from "@/db/with-org";
import { auditLogs } from "@/db/schema";
import { desc, and, eq, gte, lte, ilike, or, type SQL } from "drizzle-orm";
import { getAuditLabel, getTargetTypeLabel } from "@/lib/audit-labels";
import { formatDateTime } from "@/lib/utils/format";

function guardCell(value: string | null | undefined): string {
  if (!value) return "";
  const s = String(value);
  if (/^[=+\-@]/.test(s)) return `'${s}`;
  return s;
}

function parseDay(s: string | undefined, end = false): Date | undefined {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  const d = new Date(s + (end ? "T23:59:59.999" : "T00:00:00"));
  return isNaN(d.getTime()) ? undefined : d;
}

export async function GET(req: NextRequest) {
  const session = await requirePermission("audit:read").catch(() => null);
  if (!session) {
    return new Response("Зөвшөөрөлгүй", { status: 403 });
  }

  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const { searchParams } = new URL(req.url);
  const action  = searchParams.get("action")  ?? undefined;
  const actorId = searchParams.get("actorId") ?? undefined;
  const result  = searchParams.get("result")  ?? undefined;
  const search  = searchParams.get("search")  ?? undefined;
  const from    = searchParams.get("from")    ?? undefined;
  const to      = searchParams.get("to")      ?? undefined;

  const conditions: SQL[] = [];
  if (orgId)    conditions.push(eq(auditLogs.organizationId, orgId));
  if (action)  conditions.push(eq(auditLogs.action, action));
  if (actorId) conditions.push(eq(auditLogs.actorUserId, actorId));
  if (result)  conditions.push(eq(auditLogs.result, result));
  const fromDate = parseDay(from);
  const toDate   = parseDay(to, true);
  if (fromDate) conditions.push(gte(auditLogs.createdAt, fromDate));
  if (toDate)   conditions.push(lte(auditLogs.createdAt, toDate));
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(or(ilike(auditLogs.actorName, pattern), ilike(auditLogs.summary, pattern))!);
  }

  // RLS: org context for org users; super-admin (orgId null) exports every org via dbSystem.
  const rows = await withOrgOrSystem(orgId, (c) => c
    .select({
      createdAt:   auditLogs.createdAt,
      actorName:   auditLogs.actorName,
      action:      auditLogs.action,
      targetType:  auditLogs.targetType,
      targetLabel: auditLogs.targetLabel,
      summary:     auditLogs.summary,
      result:      auditLogs.result,
      ipAddress:   auditLogs.ipAddress,
    })
    .from(auditLogs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(auditLogs.createdAt))
    .limit(5000));

  const workbook  = new ExcelJS.Workbook();
  workbook.creator = "TaskFlow";

  const ws = workbook.addWorksheet("Үйлдлийн лог");

  ws.columns = [
    { header: "Огноо / Цаг",    key: "createdAt",   width: 22 },
    { header: "Хэн",            key: "actorName",   width: 24 },
    { header: "Үйлдэл",         key: "action",      width: 30 },
    { header: "Объект төрөл",   key: "targetType",  width: 20 },
    { header: "Объект",         key: "targetLabel", width: 30 },
    { header: "Дүгнэлт",        key: "summary",     width: 50 },
    { header: "Үр дүн",         key: "result",      width: 14 },
    { header: "IP хаяг",        key: "ipAddress",   width: 18 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.font  = { bold: true };
  headerRow.fill  = {
    type:    "pattern",
    pattern: "solid",
    fgColor: { argb: "FFE5E7EB" },
  };

  for (const row of rows) {
    ws.addRow({
      createdAt:   guardCell(formatDateTime(row.createdAt)),
      actorName:   guardCell(row.actorName),
      action:      guardCell(getAuditLabel(row.action)),
      targetType:  guardCell(getTargetTypeLabel(row.targetType)),
      targetLabel: guardCell(row.targetLabel),
      summary:     guardCell(row.summary),
      result:      row.result === "success" ? "Амжилттай" : "Амжилтгүй",
      ipAddress:   guardCell(row.ipAddress),
    });
  }

  ws.autoFilter = { from: "A1", to: "H1" };

  const buffer = await workbook.xlsx.writeBuffer();

  return new Response(buffer, {
    headers: {
      "Content-Type":        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="audit-logs.xlsx"`,
      "Cache-Control":       "no-store",
    },
  });
}
