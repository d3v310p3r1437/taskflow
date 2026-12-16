import { test, expect } from "@playwright/test";
import { openAs, connect, E2E, runStart, cleanSideEffects, type Sql } from "./_db";

// RM-01b: per-org weights + A–F scale (/settings/evaluation) and the composite score suggestion
// on a performance evaluation (plan fulfilment part only → its weight is redistributed).
test.describe.configure({ mode: "serial" });

let sql: Sql;
let since: Date;
const ts = Date.now();
const PLAN = `${E2E}${ts} composite-plan`;
const P_START = "2031-02-01";
const P_END = "2031-02-28";
const ids = { org: "", admin: "", emp: "", profile: "", evaluation: "" };

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const people = await sql`select id, email, organization_id from users where email in ('admin.a@test.local','emp1.a@test.local')`;
  const by = (e: string) => people.find((p) => p.email === e)!;
  ids.org = by("admin.a@test.local").organization_id as string;
  ids.admin = by("admin.a@test.local").id as string;
  ids.emp = by("emp1.a@test.local").id as string;
  const [prof] = await sql`select id from employee_profiles where user_id = ${ids.emp}`;
  ids.profile = prof.id as string;

  await sql`delete from evaluation_criteria where organization_id = ${ids.org}`;
  await sql`delete from grade_scale where organization_id = ${ids.org}`;
  await sql`delete from performance_evaluations where employee_id = ${ids.profile} and period_start = ${P_START} and period_end = ${P_END}`;

  // One leaf item of an active plan overlapping the period: approved at 80% (+ one at 150% → capped at 100)
  const [p] = await sql`insert into plans (organization_id, title, period_type, period_year, start_date, end_date, status, created_by)
                        values (${ids.org}, ${PLAN}, 'yearly', 2031, '2031-01-01', '2031-12-31', 'active', ${ids.admin}) returning id`;
  for (const pct of [80, 150]) {
    const [i] = await sql`insert into plan_items (organization_id, plan_id, title, owner_id, status)
                          values (${ids.org}, ${p.id}, ${`${PLAN} ${pct}`}, ${ids.emp}, 'in_progress') returning id`;
    await sql`insert into fulfillments (organization_id, plan_item_id, percentage, status, reported_by, reviewed_by, reviewed_at)
              values (${ids.org}, ${i.id}, ${pct}, 'approved', ${ids.emp}, ${ids.admin}, now())`;
  }
  const [ev] = await sql`insert into performance_evaluations (organization_id, employee_id, period_type, period_start, period_end, status, self_score, self_evaluated_at, initiated_by)
                         values (${ids.org}, ${ids.profile}, 'month', ${P_START}, ${P_END}, 'self_evaluated', 85, now(), ${ids.admin}) returning id`;
  ids.evaluation = ev.id as string;
});

test.afterAll(async () => {
  await sql`delete from performance_evaluations where id = ${ids.evaluation}`;
  await sql`delete from plans where title = ${PLAN}`;
  await sql`delete from evaluation_criteria where organization_id = ${ids.org}`;
  await sql`delete from grade_scale where organization_id = ${ids.org}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("тохиргоо: нийлбэр 100 биш бол хадгалахгүй, 60/40 + шинэ босго хадгална", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/settings/evaluation");
  await expect(page.getByText("Одоогоор анхдагч тохиргоо")).toBeVisible();
  const plan = page.getByLabel("Төлөвлөгөөний биелэлт (%)");
  const meet = page.getByLabel(/Хурлын үүрэг/);
  await plan.fill("60");
  await expect(page.getByText(/Жингийн нийлбэр 100 байх ёстой/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Хадгалах" })).toBeDisabled();
  await meet.fill("40");
  await page.getByLabel("A доод оноо").fill("95");
  await page.getByLabel("B дээд оноо").fill("94");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText("Үнэлгээний тохиргоо хадгалагдлаа.")).toBeVisible();
  const crit = await sql`select key, weight::int as w from evaluation_criteria where organization_id = ${ids.org} order by key`;
  expect(crit.map((c) => `${c.key}:${c.w}`)).toEqual(["meeting_assignments:40", "plan_fulfillment:60"]);
  await ctx.close();
});

test("нэгдсэн оноо санал болгоно; 10-аас их зөрвөл тайлбар заавал", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(`/evaluations/${ids.evaluation}`);
  // (80 + 100 capped) / 2 = 90; no meeting scores → plan part carries 100% → 90 → B (A starts at 95 now)
  await expect(page.getByTestId("composite-score")).toHaveText("90");
  await expect(page.getByTestId("composite-grade")).toHaveText("B");
  await expect(page.getByText("дахин хуваасан")).toBeVisible();
  const score = page.getByLabel(/^Оноо/);
  await expect(score).toHaveValue("90");
  await score.fill("70");
  await expect(page.getByText(/заавал — саналаас 10-аас их зөрсөн/)).toBeVisible();
  const submit = page.getByRole("button", { name: "Эцсийн үнэлгээ өгөх" });
  await expect(submit).toBeDisabled();
  await page.getByLabel(/^Тайлбар/).fill("Хугацаа хоцорсон ажлууд их байсан");
  await submit.click();
  await expect.poll(async () => (await sql`select status, final_score from performance_evaluations where id = ${ids.evaluation}`)[0])
    .toMatchObject({ status: "completed", final_score: 70 });
  const [snap] = await sql`select reference_snapshot->'composite'->>'score' as s, reference_snapshot->'composite'->>'grade' as g
                           from performance_evaluations where id = ${ids.evaluation}`;
  expect(snap).toMatchObject({ s: "90", g: "B" });
  await ctx.close();
});

test("тохиргоо хандалт: эрхгүй ажилтан /forbidden", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/settings/evaluation");
  await expect(page).toHaveURL(/\/forbidden/);
  await ctx.close();
});
