// PHASE6 6.4 (RBAC_PROPOSAL Г) + D-34 end to end: duplicate a role, narrow a scope to the own unit,
// save, and read «Хэнд?». Works on a throwaway copy so seeded roles stay untouched.
import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, type Sql } from "./_db";

let sql: Sql;
let since: Date;
let source: { id: string; name: string };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  // an org role in org A that grants hr:read (the HR role); its copy is what we edit
  [source] = await sql`select r.id, r.name from roles r
    join organizations o on o.id = r.organization_id and o.slug = 'taskflow-demo'
    join role_permissions rp on rp.role_id = r.id join permissions p on p.id = rp.permission_id and p.key = 'hr:read'
    where not r.is_system order by r.name limit 1`;
});

test.afterAll(async () => {
  await sql`delete from roles where name like ${source.name + " (хуулбар%"}`; // role_permissions cascade
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("roles: хуулах → хүрээг «Өөрийн нэгж» болгох → хадгалах → «Хэнд?»", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/roles");
  await page.getByRole("button", { name: `«${source.name}» дүрийг хуулах` }).first().click();
  await page.waitForURL(/\/roles\/[0-9a-f-]{36}\/edit$/);
  const copyId = new URL(page.url()).pathname.split("/")[2];

  const [copy] = await sql`select name from roles where id = ${copyId}`;
  expect(copy.name).toBe(`${source.name} (хуулбар)`);
  const [{ n: copied }] = await sql`select count(*)::int as n from role_permissions where role_id = ${copyId}`;
  const [{ n: original }] = await sql`select count(*)::int as n from role_permissions where role_id = ${source.id}`;
  expect(copied).toBe(original);

  // D-34: org-admin holds the org-wide key, so it may narrow it to «Өөрийн нэгж» (x → x:unit) and save
  const scope = page.getByRole("radiogroup", { name: /хүрээ/ })
    .filter({ has: page.getByRole("radio", { name: "Бүх байгууллага", checked: true }) }).first();
  const baseKey = (await scope.locator("xpath=..").locator("code").first().textContent())!.trim();
  await expect(scope.getByRole("radio", { name: "Өөрийн нэгж" })).toBeEnabled();
  await scope.getByRole("radio", { name: "Өөрийн нэгж" }).click();
  await page.getByRole("button", { name: "Эрхүүдийг хадгалах" }).click();
  await expect(page.getByText("Эрхүүд хадгалагдлаа.")).toBeVisible();
  const keys = (await sql`select p.key from role_permissions rp join permissions p on p.id = rp.permission_id where rp.role_id = ${copyId}`).map((r) => r.key as string);
  expect(keys).toContain(`${baseKey}:unit`);
  expect(keys).not.toContain(baseKey);

  // «Хэнд?» lists the roles in the organization that grant the permission
  await page.getByRole("button", { name: "Хэнд?" }).first().click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByText("Энэ эрх хэнд байгаа вэ?")).toBeVisible();
  await expect(dlg.getByText(/^Дүрүүд \(\d+\)$/)).toBeVisible();
  await ctx.close();
});
