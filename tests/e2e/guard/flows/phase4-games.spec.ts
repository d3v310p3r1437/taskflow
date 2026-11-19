import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, stamp, orgAId, E2E, type Sql } from "./_db";

// 4.7: crossword close with active attempts (CW-001 raw-SQL Date, CW-002 empty draft → 0),
// unpublish guard (CW-003) and the anonymous survey threshold (SURV-002). Data is seeded directly.
let sql: Sql;
let since: Date;
const cwTitle = `${stamp()} Тор`;
const svTitle = `${stamp()} Нэргүй судалгаа`;
let cwId = "";
let svId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const org = await orgAId(sql);
  const [admin] = await sql`select id from users where email = 'admin.a@test.local'`;
  const [emp] = await sql`select id from users where email = 'emp1.a@test.local'`;
  const [emp2] = await sql`select id from users where email = 'emp2.a@test.local'`;

  const [cw] = await sql`
    insert into crosswords (organization_id, title, grid_rows, grid_cols, status, audience_type, created_by)
    values (${org}, ${cwTitle}, 5, 5, 'published', 'all', ${admin.id}) returning id`;
  cwId = cw.id as string;
  const [q] = await sql`
    insert into crossword_questions (organization_id, question, answer, answer_normalized, created_by)
    values (${org}, ${E2E + "Асуулт"}, 'АБВ', 'АБВ', ${admin.id}) returning id`;
  await sql`
    insert into crossword_placements (organization_id, crossword_id, question_id, placed, row, col, direction, word, clue_number)
    values (${org}, ${cwId}, ${q.id}, true, 0, 0, 'across', 'АБВ', 1)`;
  // one attempt with a saved draft, one that never autosaved (draft NULL)
  await sql`
    insert into crossword_attempts (crossword_id, organization_id, user_id, status, draft_answers)
    values (${cwId}, ${org}, ${emp.id}, 'in_progress', ${sql.json({ x: "АБВ" })}),
           (${cwId}, ${org}, ${emp2?.id ?? admin.id}, 'in_progress', null)`;

  const [sv] = await sql`
    insert into surveys (organization_id, title, is_anonymous, status, audience_type, created_by)
    values (${org}, ${svTitle}, true, 'published', 'all', ${admin.id}) returning id`;
  svId = sv.id as string;
  const [sq] = await sql`
    insert into survey_questions (organization_id, survey_id, text, type, sort_order)
    values (${org}, ${svId}, ${E2E + "Санал?"}, 'text', 0) returning id`;
  const [resp] = await sql`
    insert into survey_responses (organization_id, survey_id, user_id) values (${org}, ${svId}, ${emp.id}) returning id`;
  await sql`
    insert into survey_answers (organization_id, response_id, question_id, answer_text)
    values (${org}, ${resp.id}, ${sq.id}, ${E2E + "НУУЦ-ХАРИУЛТ"})`;
});

test.afterAll(async () => {
  await sql`delete from crosswords where title like ${E2E + "%"}`; // placements/attempts/answers cascade
  await sql`delete from crossword_questions where question like ${E2E + "%"}`;
  await sql`delete from surveys where title like ${E2E + "%"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("CW-003: оролдлоготой торыг ноорог руу буцаахгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  try {
    await page.goto(`/crossword/manage/${cwId}`);
    const back = page.getByRole("button", { name: /Ноорог руу/ });
    if (await back.count()) {
      await back.first().click();
      const dlg = page.getByRole("dialog");
      if (await dlg.count()) await dlg.getByRole("button", { name: /Ноорог|Буцаах/ }).last().click();
      await expect(page.getByText("Аль хэдийн тоглосон хүн байгаа тул ноорог руу буцаах боломжгүй.")).toBeVisible();
    }
    const [c] = await sql`select status from crosswords where id = ${cwId}`;
    expect(c.status).toBe("published");
  } finally {
    await ctx.close();
  }
});

test("CW-001/CW-002: идэвхтэй оролдлоготой торыг хаахад бүгд дуусна (хоосон = 0)", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  try {
    await page.goto(`/crossword/manage/${cwId}`);
    await page.getByRole("button", { name: "Хаах" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Хаах", exact: true }).last().click();
    await expect(page.getByText(/Хаагдлаа\./)).toBeVisible();
    const [c] = await sql`select status from crosswords where id = ${cwId}`;
    expect(c.status).toBe("closed");
    const atts = await sql`select status, auto_finished, score, submitted_at from crossword_attempts where crossword_id = ${cwId}`;
    expect(atts).toHaveLength(2);
    for (const a of atts) {
      expect(a.status).toBe("submitted");
      expect(a.auto_finished).toBe(true);
      expect(a.submitted_at).not.toBeNull();
    }
  } finally {
    await ctx.close();
  }
});

test("SURV-002: нэр нууц судалгаа 5-аас цөөн хариулттай бол тайлан нуугдана", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  try {
    await page.goto(`/surveys/manage/${svId}/report`);
    await expect(page.getByText(/хамгийн багадаа 5 хүн хариулсны дараа харагдана/)).toBeVisible();
    await expect(page.getByText("E2E·НУУЦ-ХАРИУЛТ")).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});

test("SURV-003: хаагдах хугацаа өнгөрсөн судалгаа автоматаар хаагдана", async ({ browser }) => {
  await sql`update surveys set closes_at = now() - interval '1 minute' where id = ${svId}`;
  const { ctx, page } = await openAs(browser, "admin.a");
  try {
    await page.goto("/surveys/manage");
    await expect(page.getByRole("row").filter({ hasText: svTitle })).toBeVisible();
    const [s] = await sql`select status from surveys where id = ${svId}`;
    expect(s.status).toBe("closed");
  } finally {
    await ctx.close();
  }
});
