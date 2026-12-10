import { test, expect, type Page } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, stamp, E2E } from "./_db";

// RM-18: forms without react-hook-form validate with the server action's own Zod schema before
// calling it — errors appear inline and no Server Action request is sent.
// Only this form's action: the app shell runs its own Server Actions (notifications etc.) in the
// background, so match on a field name the form's payload carries.
function countActions(page: Page, field: string) {
  const seen = { n: 0 };
  page.on("request", (r) => {
    if (r.method() === "POST" && r.headers()["next-action"] && (r.postData() ?? "").includes(field)) seen.n++;
  });
  return seen;
}

test("хурал: хоосон илгээхэд алдаа талбарын доор, сервер рүү хүсэлт явахгүй", async ({ browser }) => {
  const sql = connect();
  const since = await runStart(sql);
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/meetings/new");
  const actions = countActions(page, "meetingDate");
  await page.getByRole("button", { name: "Хурал үүсгэх" }).click();

  const title = page.getByPlaceholder("Хурлын нэр");
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("alert").filter({ hasText: "Энэ талбарыг бөглөнө үү." }).first()).toBeVisible();
  await expect(title).toBeFocused();
  expect(actions.n).toBe(0);
  await expect(page).not.toHaveURL(/\/meetings\/[0-9a-f-]{36}$/);

  // The counter does see this form's action: a valid submit sends exactly one.
  const title2 = `${stamp()} RM-18`;
  await title.fill(title2);
  await page.locator('input[type="date"]').fill("2026-11-10");
  await page.getByRole("button", { name: "Хурал үүсгэх" }).click();
  await page.waitForURL(/\/meetings\/[0-9a-f-]{36}$/);
  expect(actions.n).toBe(1);
  await ctx.close();
  await sql`delete from meetings where title like ${E2E + "%RM-18"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("хүсэлт: хүлээн авагчгүй илгээхэд алдаа харуулна, сервер рүү хүсэлт явахгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/requests/new");
  const actions = countActions(page, "assigneeId");
  await page.getByLabel("Гарчиг").fill("RM-18 шалгалт");
  await page.getByRole("button", { name: "Илгээх", exact: true }).click();

  await expect(page.getByText("Хүлээн авагч сонгоно уу.").first()).toBeVisible();
  expect(actions.n).toBe(0);
  await expect(page).toHaveURL(/\/requests\/new$/);
  await ctx.close();
});
