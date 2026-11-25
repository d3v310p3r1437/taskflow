import { test, expect } from "@playwright/test";
import ExcelJS from "exceljs";
import { openAs, E2E } from "./_db";

// 7.2 (DEP-004 / D-35): quiz Excel import now reads with exceljs instead of `xlsx`.
// Preview only — nothing is written to the DB.

async function workbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Асуултууд");
  ws.addRow(["Ангилал", "Асуулт", "Хүндрэл", "Хариулт 1", "Хариулт 2", "Хариулт 3", "Зөв дугаар", "Тайлбар"]);
  // valid row: rich text question + formula as the correct number
  ws.addRow([
    `${E2E}Ангилал`,
    { richText: [{ text: "Монгол улсын " }, { font: { bold: true }, text: "нийслэл" }, { text: "?" }] },
    "амархан", "Дархан", "Улаанбаатар", "Эрдэнэт",
    { formula: "1+1", result: 2 }, "",
  ]);
  ws.addRow([]); // blank row is skipped
  // invalid row (spreadsheet row 4): no question text
  ws.addRow([`${E2E}Ангилал`, "", "дунд", "А", "Б", "", 1, ""]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test("quiz bank Excel import preview reads .xlsx and rejects legacy .xls", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/quiz/bank");
  await page.getByRole("button", { name: "Excel импорт" }).click();
  const dialog = page.getByRole("dialog");

  await dialog.locator('input[type="file"]').setInputFiles({
    name: "questions.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await workbook(),
  });
  await dialog.getByText("Байхгүй ангиллыг автоматаар үүсгэх").click();

  await expect(dialog.getByText("Нийт:")).toContainText("2");
  await expect(dialog.getByText("Зөв:")).toContainText("1");
  await expect(dialog.getByText("Алдаатай:")).toContainText("1");
  const errRow = dialog.locator("tbody tr").first();
  await expect(errRow).toContainText("4");
  await expect(errRow).toContainText("Асуулт хоосон байна.");

  // legacy OLE2 (.xls) signature → clear message instead of a parse attempt
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "old.xls",
    mimeType: "application/vnd.ms-excel",
    buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]),
  });
  await expect(page.getByText("Хуучин .xls формат дэмжигдэхгүй", { exact: false })).toBeVisible();

  await ctx.close();
});
