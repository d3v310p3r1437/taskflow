import { type NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import ExcelJS from "exceljs";
import { eq, inArray, and } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { db } from "@/db";
import {
  plans,
  planItems,
  planItemCollaborators,
  fulfillments,
  evaluations,
  orgUnits,
  users,
  userRoles,
  roles,
  rolePermissions,
  permissions,
} from "@/db/schema";
import { isSuperAdmin } from "@/lib/rbac";
import { computePlanCompletion } from "@/lib/fulfillment-utils";
import type { FulfillmentMapEntry } from "@/lib/fulfillment-utils";

// ── Auth helpers (inline — no server-action throws in route handlers) ──

async function hasPermission(userId: string, permKey: string): Promise<boolean> {
  if (await isSuperAdmin(userId)) return true;

  const userRoleRows = await db
    .select({ roleId: userRoles.roleId })
    .from(userRoles)
    .where(eq(userRoles.userId, userId));
  if (!userRoleRows.length) return false;

  const roleIds = userRoleRows.map((r) => r.roleId);
  const granted = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(inArray(rolePermissions.roleId, roleIds));

  return granted.some((p) => p.key === permKey);
}

// ── Fulfillment priority ────────────────────────────────────────

const FULFILLMENT_PRIORITY: Record<string, number> = {
  approved: 3,
  submitted: 2,
  draft: 1,
  rejected: 0,
};

// ── Period label helpers ────────────────────────────────────────

const PERIOD_LABEL: Record<string, string> = {
  yearly: "Жилийн",
  quarterly: "Улирлын",
  monthly: "Сарын",
};

function formatPeriodLabel(
  periodType: string,
  periodYear: number,
  periodQuarter: number | null,
  periodMonth: number | null
): string {
  if (periodType === "quarterly" && periodQuarter) {
    return `${periodYear} оны ${periodQuarter}-р улирал`;
  }
  if (periodType === "monthly" && periodMonth) {
    return `${periodYear} оны ${periodMonth}-р сар`;
  }
  return `${periodYear} он (${PERIOD_LABEL[periodType] ?? periodType})`;
}

const FULFILLMENT_STATUS_LABEL: Record<string, string> = {
  draft: "Ноорог",
  submitted: "Илгээгдсэн",
  approved: "Баталгаажсан",
  rejected: "Татгалзсан",
};

// ── GET handler ────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  // 1. Session check
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return new NextResponse("Нэвтрэх шаардлагатай.", { status: 401 });
  }
  const userId = session.user.id;

  // 2. Permission check
  const allowed = await hasPermission(userId, "reports:export");
  if (!allowed) {
    return new NextResponse("Тайлан экспорт хийх эрх байхгүй.", { status: 403 });
  }

  // 3. planId validation
  const { searchParams } = new URL(req.url);
  const planId = searchParams.get("planId");
  if (!planId) {
    return new NextResponse("planId шаардлагатай.", { status: 400 });
  }

  // 4. Fetch plan + org scope check
  const [planRow] = await db
    .select({
      id: plans.id,
      organizationId: plans.organizationId,
      title: plans.title,
      periodType: plans.periodType,
      periodYear: plans.periodYear,
      periodQuarter: plans.periodQuarter,
      periodMonth: plans.periodMonth,
      status: plans.status,
      usesWeighting: plans.usesWeighting,
      orgUnitName: orgUnits.name,
    })
    .from(plans)
    .leftJoin(orgUnits, eq(plans.orgUnitId, orgUnits.id))
    .where(eq(plans.id, planId))
    .limit(1);

  if (!planRow) {
    return new NextResponse("Төлөвлөгөө олдсонгүй.", { status: 404 });
  }

  // Super-admin bypasses org check; others must belong to the same org
  const superAdmin = await isSuperAdmin(userId);
  if (!superAdmin) {
    const [userRow] = await db
      .select({ organizationId: users.organizationId })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!userRow || planRow.organizationId !== userRow.organizationId) {
      return new NextResponse("Энэ тайланд хандах эрх байхгүй.", { status: 403 });
    }
  }

  // 5. Fetch data
  const itemRows = await db
    .select({
      id: planItems.id,
      parentId: planItems.parentId,
      title: planItems.title,
      baseline: planItems.baseline,
      targetDescription: planItems.targetDescription,
      targetValue: planItems.targetValue,
      unitOfMeasure: planItems.unitOfMeasure,
      weight: planItems.weight,
      orderIndex: planItems.orderIndex,
      ownerId: planItems.ownerId,
      ownerName: users.name,
    })
    .from(planItems)
    .leftJoin(users, eq(planItems.ownerId, users.id))
    .where(eq(planItems.planId, planId))
    .orderBy(planItems.orderIndex);

  const itemIds = itemRows.map((i) => i.id);

  const collabRows =
    itemIds.length > 0
      ? await db
          .select({
            planItemId: planItemCollaborators.planItemId,
            userName: users.name,
          })
          .from(planItemCollaborators)
          .leftJoin(users, eq(planItemCollaborators.userId, users.id))
          .where(inArray(planItemCollaborators.planItemId, itemIds))
      : [];

  const collabMap = new Map<string, string[]>();
  for (const c of collabRows) {
    const names = collabMap.get(c.planItemId) ?? [];
    if (c.userName) names.push(c.userName);
    collabMap.set(c.planItemId, names);
  }

  const fulfillmentRows =
    itemIds.length > 0
      ? await db
          .select({
            planItemId: fulfillments.planItemId,
            percentage: fulfillments.percentage,
            status: fulfillments.status,
          })
          .from(fulfillments)
          .where(inArray(fulfillments.planItemId, itemIds))
      : [];

  const fulfillmentMap = new Map<string, FulfillmentMapEntry>();
  for (const f of fulfillmentRows) {
    const existing = fulfillmentMap.get(f.planItemId);
    const newP = FULFILLMENT_PRIORITY[f.status] ?? 0;
    const oldP = existing ? (FULFILLMENT_PRIORITY[existing.status] ?? 0) : -1;
    if (newP > oldP) {
      fulfillmentMap.set(f.planItemId, { percentage: f.percentage, status: f.status });
    }
  }

  const evalRows =
    itemIds.length > 0
      ? await db
          .select({
            targetId: evaluations.targetId,
            evaluationType: evaluations.evaluationType,
            scorePercentage: evaluations.scorePercentage,
          })
          .from(evaluations)
          .where(
            and(
              eq(evaluations.targetType, "plan_item"),
              inArray(evaluations.targetId, itemIds)
            )
          )
      : [];

  const evalMap = new Map<string, { selfPct: number | null; managerPct: number | null }>();
  for (const e of evalRows) {
    const entry = evalMap.get(e.targetId) ?? { selfPct: null, managerPct: null };
    if (e.evaluationType === "self") entry.selfPct = parseFloat(e.scorePercentage);
    else if (e.evaluationType === "manager") entry.managerPct = parseFloat(e.scorePercentage);
    evalMap.set(e.targetId, entry);
  }

  const { officialPct, preliminaryPct } = computePlanCompletion(
    itemRows.map((i) => ({ id: i.id, parentId: i.parentId, weight: i.weight })),
    fulfillmentMap,
    planRow.usesWeighting
  );

  // Flatten in hierarchical order
  function flattenByHierarchy<T extends { id: string; parentId: string | null; orderIndex: number }>(
    items: T[]
  ): T[] {
    const result: T[] = [];
    function visit(item: T) {
      result.push(item);
      const children = items
        .filter((i) => i.parentId === item.id)
        .sort((a, b) => a.orderIndex - b.orderIndex);
      for (const child of children) visit(child);
    }
    const roots = items.filter((i) => !i.parentId).sort((a, b) => a.orderIndex - b.orderIndex);
    for (const root of roots) visit(root);
    return result;
  }

  const ordered = flattenByHierarchy(itemRows);

  // Depth map for indentation
  const depthMap = new Map<string, number>();
  for (const item of ordered) {
    if (!item.parentId) depthMap.set(item.id, 0);
    else depthMap.set(item.id, (depthMap.get(item.parentId) ?? 0) + 1);
  }

  // 6. Build Excel workbook
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TaskFlow";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Биелэлтийн тайлан");

  const COLS = planRow.usesWeighting ? 10 : 9;
  const lastCol = String.fromCharCode(64 + COLS); // A..J or A..I

  // Header rows
  sheet.mergeCells(`A1:${lastCol}1`);
  const titleCell = sheet.getCell("A1");
  titleCell.value = `ТӨЛӨВЛӨГӨӨНИЙ БИЕЛЭЛТИЙН ТАЙЛАН — ${planRow.title.toUpperCase()}`;
  titleCell.font = { bold: true, size: 13 };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 22;

  sheet.mergeCells(`A2:${lastCol}2`);
  const infoCell = sheet.getCell("A2");
  const periodLabel = formatPeriodLabel(
    planRow.periodType,
    planRow.periodYear,
    planRow.periodQuarter,
    planRow.periodMonth
  );
  infoCell.value = [
    `Хугацаа: ${periodLabel}`,
    planRow.orgUnitName ? `Нэгж: ${planRow.orgUnitName}` : null,
    `Нийт биелэлт: ${officialPct.toFixed(1)}%`,
  ]
    .filter(Boolean)
    .join("   |   ");
  infoCell.font = { size: 10, color: { argb: "FF666666" } };
  infoCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(2).height = 16;

  sheet.getRow(3).height = 6; // spacer

  // Column header row
  const HEADER_ROW = 4;
  const headerFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF3B4A6B" },
  };

  const columns: Array<{ header: string; width: number }> = [
    { header: "№", width: 5 },
    { header: "Зорилтын нэр", width: 38 },
    { header: "Суурь түвшин", width: 22 },
    { header: "Зорилтот түвшин", width: 22 },
    ...(planRow.usesWeighting ? [{ header: "Жин %", width: 8 }] : []),
    { header: "Биелэлт %", width: 12 },
    { header: "Биелэлт статус", width: 16 },
    { header: "Өөрийн үнэлгээ %", width: 16 },
    { header: "Удирдлагын үнэлгээ %", width: 20 },
    { header: "Хариуцагч", width: 26 },
  ];

  sheet.columns = columns.map((c) => ({ width: c.width }));

  const headerRow = sheet.getRow(HEADER_ROW);
  columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = headerFill;
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF5A6A8A" } },
      bottom: { style: "thin", color: { argb: "FF5A6A8A" } },
      left: { style: "thin", color: { argb: "FF5A6A8A" } },
      right: { style: "thin", color: { argb: "FF5A6A8A" } },
    };
  });
  headerRow.height = 30;

  // Data rows
  let rowNum = 0;
  for (const item of ordered) {
    rowNum += 1;
    const depth = depthMap.get(item.id) ?? 0;
    const isParent = ordered.some((i) => i.parentId === item.id);
    const f = fulfillmentMap.get(item.id) ?? null;
    const e = evalMap.get(item.id) ?? { selfPct: null, managerPct: null };
    const fulfillPct = f ? parseFloat(f.percentage) : null;
    const responsible = [item.ownerName, ...(collabMap.get(item.id) ?? [])]
      .filter(Boolean)
      .join(", ");

    const titleIndent = "  ".repeat(depth);
    const values: unknown[] = [
      rowNum,
      `${titleIndent}${item.title}`,
      item.baseline ?? "—",
      item.targetDescription ?? "—",
      ...(planRow.usesWeighting
        ? [parseFloat(item.weight) > 0 ? parseFloat(item.weight) : null]
        : []),
      fulfillPct,
      f ? (FULFILLMENT_STATUS_LABEL[f.status] ?? f.status) : "—",
      e.selfPct,
      e.managerPct,
      responsible || "—",
    ];

    const dataRow = sheet.addRow(values);
    dataRow.height = 18;

    const rowBg = isParent ? "FFEEF0F6" : "FFFFFFFF";
    const altBg = rowNum % 2 === 0 && !isParent ? "FFF8F9FC" : rowBg;

    dataRow.eachCell((cell, colNum) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: altBg } };
      cell.border = {
        bottom: { style: "hair", color: { argb: "FFDDDDDD" } },
      };
      cell.font = isParent ? { bold: true, size: 10 } : { size: 10 };
      cell.alignment = { vertical: "middle", wrapText: false };

      // Center numeric columns
      if (colNum === 1) cell.alignment = { horizontal: "center", vertical: "middle" };
      if (planRow.usesWeighting && colNum === 5) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.numFmt = '0.0"%"';
      }
      const pctColStart = planRow.usesWeighting ? 6 : 5;
      if (colNum === pctColStart) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        if (typeof cell.value === "number") {
          cell.numFmt = '0.0"%"';
          cell.font = {
            ...cell.font,
            color: {
              argb:
                cell.value >= 80
                  ? "FF166534"
                  : cell.value >= 50
                  ? "FF854D0E"
                  : "FF991B1B",
            },
          };
        }
      }
      if (colNum === pctColStart + 1) cell.alignment = { horizontal: "center", vertical: "middle" };
      if (colNum === pctColStart + 2) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        if (typeof cell.value === "number") cell.numFmt = '0.0"%"';
      }
      if (colNum === pctColStart + 3) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        if (typeof cell.value === "number") cell.numFmt = '0.0"%"';
      }
    });
  }

  // Total row
  const totalValues: unknown[] = [
    "",
    "Нийт биелэлт",
    "",
    "",
    ...(planRow.usesWeighting ? [""] : []),
    officialPct,
    preliminaryPct !== officialPct ? `урьдч: ${preliminaryPct.toFixed(1)}%` : "",
    "",
    "",
    "",
  ];
  const totalRow = sheet.addRow(totalValues);
  totalRow.height = 20;
  totalRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3B4A6B" } };
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = {
      top: { style: "thin", color: { argb: "FF5A6A8A" } },
    };
  });
  const pctColStart = planRow.usesWeighting ? 6 : 5;
  const totalPctCell = totalRow.getCell(pctColStart);
  if (typeof totalPctCell.value === "number") totalPctCell.numFmt = '0.0"%"';

  // Freeze header row
  sheet.views = [{ state: "frozen", ySplit: HEADER_ROW }];

  // 7. Stream response
  const buffer = await workbook.xlsx.writeBuffer();
  const safeTitle = planRow.title.replace(/[^\wЀ-ӿ]/g, "_").slice(0, 40);
  const filename = `taskflow_report_${safeTitle}_${planRow.periodYear}.xlsx`;

  return new NextResponse(buffer as ArrayBuffer, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  });
}
