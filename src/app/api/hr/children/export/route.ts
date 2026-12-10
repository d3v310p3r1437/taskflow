import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { getOrgChildrenData } from "@/server/actions/employee-extra";
import { fmtAgeYMD } from "@/lib/utils/parse-register";
import { ubToday } from "@/lib/utils/tz";

function guardCell(value: string | null | undefined): string {
  if (!value) return "";
  const s = String(value);
  if (/^[=+\-@]/.test(s)) return `'${s}`;
  return s;
}

function genderLabel(gender: string | null): string {
  if (gender === "male") return "Эрэгтэй";
  if (gender === "female") return "Эмэгтэй";
  return "";
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const type      = searchParams.get("type") === "adult" ? "adult" : "minor";
  const orgUnitId = searchParams.get("orgUnitId") ?? undefined;

  // getOrgChildrenData нь эрх/scope/шүүлтийг өөрөө шалгана.
  let rows;
  try {
    rows = await getOrgChildrenData(orgUnitId);
  } catch {
    return new Response("Зөвшөөрөлгүй", { status: 403 });
  }

  const filtered = rows.filter(r => (type === "minor" ? r.isUnder16 : !r.isUnder16));

  const workbook   = new ExcelJS.Workbook();
  workbook.creator = "TaskFlow";

  const sheetName = type === "minor" ? "Насанд хүрээгүй" : "Насанд хүрсэн";
  const ws = workbook.addWorksheet(sheetName);

  ws.columns = [
    { header: "Нэгж",          key: "unitName",     width: 26 },
    { header: "Албан тушаал",  key: "positionName", width: 28 },
    { header: "Ажилтан",       key: "employeeName", width: 28 },
    { header: "Хүүхдийн нэр",  key: "childName",    width: 22 },
    { header: "Регистрийн дугаар", key: "registrationNo", width: 18 },
    { header: "Төрсөн огноо",  key: "birthDate",    width: 16 },
    { header: "Нас",           key: "age",          width: 22 },
    { header: "Хүйс",          key: "gender",       width: 12 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.font  = { bold: true };
  headerRow.fill  = {
    type:    "pattern",
    pattern: "solid",
    fgColor: { argb: "FFE5E7EB" },
  };

  for (const row of filtered) {
    ws.addRow({
      childName:    guardCell(row.firstName ?? ""), // нэр л — овог харуулахгүй
      birthDate:    guardCell(row.birthDate),
      registrationNo: guardCell(row.registrationNo),
      age:          guardCell(fmtAgeYMD(row.birthDate)),
      gender:       genderLabel(row.gender),
      employeeName: guardCell(row.employeeName),
      unitName:     guardCell(row.unitName),
      positionName: guardCell(row.positionName),
    });
  }

  ws.autoFilter = { from: "A1", to: "H1" };

  const buffer = await workbook.xlsx.writeBuffer();

  const today    = ubToday();
  const filename = type === "minor"
    ? `Насанд_хурээгүй_хүүхэд_${today}.xlsx`
    : `Насанд_хурсэн_хүүхэд_${today}.xlsx`;

  return new Response(buffer, {
    headers: {
      "Content-Type":        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control":       "no-store",
    },
  });
}
