// AUTH-009 (4.2a): the on-leave and compliance gates also hold for server actions called
// directly (forged Next-Action POST), while the actions a gated user needs keep working and the
// page re-render after an allowed action does not break.
import fs from "node:fs";
import { test, expect, type APIRequestContext } from "@playwright/test";
import { login } from "../../helpers";
import { asUser } from "../fixtures";
import { openAs, connect, runStart, cleanSideEffects, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from quizzes where title like ${E2E + "%"}`;
  await sql`delete from employee_change_requests where payload->>'phone2' like ${E2E + "%"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

function actionId(file: string, name: string): string {
  type Ref = { exportedName?: string; filename?: string };
  const m = JSON.parse(fs.readFileSync(".next/server/server-reference-manifest.json", "utf8")) as {
    node: Record<string, Ref & { workers: Record<string, Ref> }>;
  };
  const is = (r: Ref) => r.exportedName === name && r.filename === file;
  for (const [id, v] of Object.entries(m.node)) if (is(v) || Object.values(v.workers).some(is)) return id;
  throw new Error(`action ${file}#${name} not in manifest (build first)`);
}

/** POST a server action the way a forged client would; true = it returned a value, false = it threw. */
async function call(req: APIRequestContext, file: string, name: string, args: unknown[] = []): Promise<boolean> {
  const res = await req.post("/my-profile", {
    headers: {
      "Next-Action": actionId(`src/server/actions/${file}.ts`, name),
      "Content-Type": "text/plain;charset=UTF-8",
      Accept: "text/x-component",
    },
    data: JSON.stringify(args),
    maxRedirects: 0,
  });
  const body = await res.text();
  // refused = a thrown error (E{…} row / non-200) or an ActionResult { ok: false } from an action that catches
  return res.status() === 200 && !/^\d+:E\{/m.test(body) && !/"ok":false/.test(body);
}

test("AUTH-009: чөлөөтэй ажилтан зөвшөөрөгдөөгүй action-ийг шууд дуудаж чадахгүй", async ({ browser }) => {
  const ctx = await login(browser, "emp3.a@test.local"); // on_leave in the seed, no management permission
  try {
    expect(await call(ctx.request, "announcements", "getUnreadAnnouncementCount")).toBe(false);
    expect(await call(ctx.request, "notifications", "getUnreadCount")).toBe(true);      // self
    expect(await call(ctx.request, "quiz-take", "getMyQuizzes")).toBe(false);           // quiz ≠ leave
  } finally {
    await ctx.close();
  }
});

test("AUTH-009: чөлөөтэй ажилтан /my-profile-д хүсэлтээ цуцлах нь ажиллана (дахин рендер эвдрэхгүй)", async ({ browser }) => {
  const phone = `${E2E}${Date.now()}`;
  const [u] = await sql`select u.id, ep.id as pid, ep.organization_id as org from users u
                        join employee_profiles ep on ep.user_id = u.id where u.email = 'emp3.a@test.local'`;
  const blank = { phone2: null, emergencyContactName: null, emergencyContactRelation: null, emergencyContactPhone: null, permanentAddress: null, temporaryAddress: null };
  const [r] = await sql`insert into employee_change_requests
      (employee_id, requested_by, organization_id, entity_type, action, payload, old_payload, status)
    values (${u.pid}, ${u.id}, ${u.org}, 'profile', 'update', ${sql.json({ ...blank, phone2: phone })}, ${sql.json(blank)}, 'pending')
    returning id`;
  const ctx = await login(browser, "emp3.a@test.local");
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(15_000);
    await page.goto("/my-profile");
    const section = page.getByRole("region", { name: /ХН-д хүлээгдэж буй хүсэлт/ });
    await section.getByRole("button", { name: "Цуцлах" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Цуцлах" }).click();
    await expect(page.getByText("Хүсэлт цуцлагдлаа.")).toBeVisible();
    await expect.poll(async () => (await sql`select status from employee_change_requests where id = ${r.id}`)[0].status).toBe("cancelled");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible(); // page still rendered
  } finally {
    await ctx.close();
  }
});

test("AUTH-009: заавал тест хэтэрсэн ажилтан зөвхөн self + тестийн action дуудна", async ({ browser }) => {
  const ctx = await asUser(browser, "emp1.a");
  try {
    // control: not gated yet
    expect(await call(ctx.request, "announcements", "getUnreadAnnouncementCount")).toBe(true);

    const [u] = await sql`select id, organization_id as org from users where email = 'emp1.a@test.local'`;
    const [admin] = await sql`select id from users where email = 'admin.a@test.local'`;
    const [q] = await sql`insert into quizzes (organization_id, title, available_from, available_to, duration_minutes,
                            mode, status, compliance_due_at, created_by)
                          values (${u.org}, ${`${E2E}Заавал тест`}, now() - interval '10 days', now() + interval '10 days', 10,
                                  'compliance', 'published', now() - interval '1 day', ${admin.id}) returning id`;
    await sql`insert into quiz_targets (quiz_id, organization_id, user_id) values (${q.id}, ${u.org}, ${u.id})`;

    expect(await call(ctx.request, "announcements", "getUnreadAnnouncementCount")).toBe(false);
    expect(await call(ctx.request, "notifications", "getUnreadCount")).toBe(true);           // self
    expect(await call(ctx.request, "quiz-take", "getMyComplianceQuizzes")).toBe(true);       // quiz

    // the layouts agree: a normal page sends them to /quiz
    const page = await ctx.newPage();
    await page.goto("/tasks/my");
    await expect(page).toHaveURL(/\/quiz/);
  } finally {
    await sql`delete from quizzes where title like ${E2E + "%"}`;
    await ctx.close();
  }
});

test("AUTH-009: хаалтгүй хэрэглэгчид өөрчлөлтгүй", async ({ browser }) => {
  const { ctx } = await openAs(browser, "manager.a");
  try {
    expect(await call(ctx.request, "announcements", "getUnreadAnnouncementCount")).toBe(true);
    expect(await call(ctx.request, "quiz-take", "getMyQuizzes")).toBe(true);
  } finally {
    await ctx.close();
  }
});
