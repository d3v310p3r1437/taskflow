import { test, expect } from "@playwright/test";
import ExcelJS from "exceljs";
import { openAs, connect, type Sql } from "./_db";

// Хүүхдийн Excel: «Хүүхдийн нэр» зөвхөн нэр (овоггүй), дараа нь «Регистрийн дугаар» багана.
const REG = "ТЭ26081011";
let sql: Sql;
let child: { id: string; first_name: string; registration_no: string | null; minor: boolean } | undefined;

test.beforeAll(async () => {
  sql = connect();
  [child] = await sql`select c.id, c.first_name, c.registration_no,
                             (c.birth_date > current_date - interval '16 years') as minor
                      from employee_children c
                      join employee_profiles p on p.id = c.employee_id
                      join users u on u.id = p.user_id
                      join organizations o on o.id = u.organization_id
                      where o.slug = 'taskflow-demo' and c.birth_date is not null
                      order by c.id limit 1` as unknown as (typeof child)[];
  if (child) await sql`update employee_children set registration_no = ${REG} where id = ${child.id}`;
});

test.afterAll(async () => {
  if (child) await sql`update employee_children set registration_no = ${child.registration_no} where id = ${child.id}`;
  await sql.end();
});

test("хүүхдийн экспорт — нэр зөвхөн, регистрийн багана нэрийн дараа", async ({ browser }) => {
  test.skip(!child, "seed-д хүүхэд алга");
  const { ctx, page } = await openAs(browser, "hr.a");
  for (const type of ["minor", "adult"] as const) {
    const res = await page.request.get(`/api/hr/children/export?type=${type}`);
    expect(res.status()).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.body()) as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    const headers = (ws.getRow(1).values as unknown[]).slice(1);
    const nameCol = headers.indexOf("Хүүхдийн нэр") + 1; // 1-based cell index
    expect(headers[nameCol]).toBe("Регистрийн дугаар");
    expect(headers.indexOf("Нас") + 1).toBeGreaterThan(nameCol + 1);

    for (let r = 2; r <= ws.rowCount; r++) {
      const name = String(ws.getRow(r).getCell(nameCol).value ?? "").trim();
      expect(name.split(/\s+/).length).toBeLessThanOrEqual(1); // нэр л, овоггүй
    }
    if ((type === "minor") === child!.minor) {
      const row = ws.getRows(2, ws.rowCount - 1)?.find((r) => r.getCell(nameCol + 1).value === REG);
      expect(row?.getCell(nameCol).value).toBe(child!.first_name);
    }
  }
  await ctx.close();
});

// Ажлаас чөлөөлөгдсөн (archive) ажилтны хүүхэд жагсаалт/экспортод харагдахгүй (Q-13 «нийт» дүрэм)
test("архивласан ажилтны хүүхэд жагсаалт болон экспортод орохгүй", async ({ browser }) => {
  test.skip(!child, "seed-д хүүхэд алга");
  const [p] = await sql`select p.id, p.profile_status from employee_profiles p
                        join employee_children c on c.employee_id = p.id where c.id = ${child!.id}`;
  await sql`update employee_profiles set profile_status = 'archive' where id = ${p.id}`;
  try {
    const { ctx, page } = await openAs(browser, "hr.a");
    const type = child!.minor ? "minor" : "adult";
    const res = await page.request.get(`/api/hr/children/export?type=${type}`);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.body()) as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    const values = ws.getRows(1, ws.rowCount)?.flatMap((r) => (r.values as unknown[])) ?? [];
    expect(values).not.toContain(REG);

    await page.goto("/hr?tab=children");
    await expect(page.getByText("Нийт хүүхэд", { exact: true })).toBeVisible();
    await expect(page.getByText(child!.first_name)).toHaveCount(0);
    await ctx.close();
  } finally {
    await sql`update employee_profiles set profile_status = ${p.profile_status} where id = ${p.id}`;
  }
});
