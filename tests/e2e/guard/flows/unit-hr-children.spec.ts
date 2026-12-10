import { test, expect } from "@playwright/test";
import { openAs, connect, E2E, type Sql } from "./_db";

// A role with only children:read:unit (no hr:read) opens «Хүний нөөц» on the children register —
// the unit filter used to require hr:read and sent such users to /forbidden.
// workers: 1 → the temporary role on emp1.a cannot leak into other specs (removed in afterAll)
let sql: Sql;
let roleId = "";

test.beforeAll(async () => {
  sql = connect();
  const [u] = await sql`select id, organization_id from users where email = 'emp1.a@test.local'`;
  const [r] = await sql`insert into roles (organization_id, name, description, is_system)
                        values (${u.organization_id}, ${E2E + "unit-hr"}, 'e2e', false) returning id`;
  roleId = r.id as string;
  await sql`insert into role_permissions (role_id, permission_id)
            select ${roleId}, id from permissions where key in ('children:read:unit', 'employee:read-own')`;
  await sql`insert into user_roles (user_id, role_id) values (${u.id}, ${roleId})`;
});

test.afterAll(async () => {
  if (roleId) {
    await sql`delete from user_roles where role_id = ${roleId}`;
    await sql`delete from role_permissions where role_id = ${roleId}`;
    await sql`delete from roles where id = ${roleId}`;
  }
  await sql.end();
});

test("children:read:unit-тэй дүр «Хүний нөөц» → Хүүхдийн бүртгэл нээгдэнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/hr");
  await expect(page).not.toHaveURL(/\/forbidden/);
  await expect(page.getByRole("heading", { name: "Хүний нөөц" })).toBeVisible();
  // Only one tab is visible, so the tab bar is hidden — the children register itself shows
  await expect(page.getByText("Нийт хүүхэд", { exact: true })).toBeVisible();
  // No employees / dashboard tabs without hr:read
  await expect(page.getByRole("link", { name: "Ажилчид" })).toHaveCount(0);
  // Unit filter renders (it used to throw FORBIDDEN)
  await expect(page.getByRole("button", { name: "Бүгд нэгж", exact: true })).toBeVisible();
  // Parent names are not links to /hr/[id] (that page needs hr:read)
  await expect(page.locator('main a[href^="/hr/"]')).toHaveCount(0);
  await ctx.close();
});
