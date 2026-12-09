import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { login, TEST_PASSWORD } from "../helpers";

// Better-Auth rate-limits sign-in; keep attempts spaced.
const pause = () => new Promise((r) => setTimeout(r, 12_000));
const signIn = (request: import("@playwright/test").APIRequestContext, email: string) =>
  request.post("/api/auth/sign-in/email", {
    data: { email, password: TEST_PASSWORD },
    headers: { Origin: new URL(test.info().project.use.baseURL ?? "http://localhost:3001").origin },
  });

test.describe.configure({ mode: "serial" });

test("inactive user cannot sign in (Q-22/Q-23)", async ({ request }) => {
  await pause();
  const res = await signIn(request, "former.a@test.local");
  expect(res.status()).not.toBe(200);
});

test("SEC-004: inactive user cannot sign in with an upper-cased email", async ({ request }) => {
  await pause();
  const res = await signIn(request, "FORMER.a@test.local");
  expect(res.status()).not.toBe(200);
});

test("wrong password is rejected", async ({ request }) => {
  await pause();
  const res = await request.post("/api/auth/sign-in/email", {
    data: { email: "emp1.a@test.local", password: "definitely-wrong" },
    headers: { Origin: new URL(test.info().project.use.baseURL ?? "http://localhost:3001").origin },
  });
  expect(res.status()).not.toBe(200);
});

test("AUTH-008: public sign-up endpoint is closed", async ({ request }) => {
  const res = await request.post("/api/auth/sign-up/email", {
    data: { email: `e2e.signup.${Date.now()}@test.local`, password: "Sign-up-1234!", name: "E2E" },
    headers: { Origin: new URL(test.info().project.use.baseURL ?? "http://localhost:3001").origin },
  });
  expect(res.status()).not.toBe(200);
});

test("AUTH-009: a pending temporary password only allows /change-password", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const email = "emp4.a@test.local";
  try {
    await sql`update users set must_change_password = true where email = ${email}`;
    await pause();
    const ctx = await login(browser, email);
    const page = await ctx.newPage();
    for (const path of ["/dashboard", "/meetings", "/my-profile"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/change-password/);
    }
    await ctx.close();
  } finally {
    await sql`update users set must_change_password = false where email = ${email}`;
    await sql.end();
  }
});

test("Q-23: a revoked session lands on /login (no redirect loop with the stale cookie)", async ({ browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    await pause();
    const ctx = await login(browser, "emp3.a@test.local");
    await sql`delete from sessions where user_id = (select id from users where email = 'emp3.a@test.local')`;
    const page = await ctx.newPage();
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator("#email")).toBeVisible();
    await ctx.close();
  } finally {
    await sql.end();
  }
});

test("a successful sign-in records last_login_at and clears the failure counter (RM-07 3b: hooks on dbSystem)", async ({ request }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const email = "emp4.a@test.local";
  try {
    await sql`update users set failed_login_count = 2, last_login_at = null where email = ${email}`;
    await pause();
    const res = await signIn(request, email);
    expect(res.status()).toBe(200);
    const [row] = await sql<{ last_login_at: Date | null; failed_login_count: number }[]>`
      select last_login_at, failed_login_count from users where email = ${email}`;
    expect(row.last_login_at).not.toBeNull();
    expect(row.failed_login_count).toBe(0);
  } finally {
    await sql`update users set failed_login_count = 0 where email = ${email}`;
    await sql.end();
  }
});

test("D-26: after 5 attempts the next one locks the account for 15 minutes, even the right password is refused", async ({ request }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const email = "emp3.a@test.local";
  const origin = new URL(test.info().project.use.baseURL ?? "http://localhost:3001").origin;
  try {
    await sql`update users set failed_login_count = 4, locked_until = null where email = ${email}`;
    await pause();
    const fifth = await request.post("/api/auth/sign-in/email", {
      data: { email, password: "definitely-wrong" },
      headers: { Origin: origin },
    });
    expect(fifth.status()).toBe(401); // 5th attempt: password still checked
    const sixth = await request.post("/api/auth/sign-in/email", {
      data: { email, password: "definitely-wrong" },
      headers: { Origin: origin },
    });
    expect(sixth.status()).toBe(403); // 6th attempt: locked before the password check
    const [row] = await sql<{ locked_until: Date | null; failed_login_count: number }[]>`
      select locked_until, failed_login_count from users where email = ${email}`;
    expect(row.locked_until).not.toBeNull();
    expect(row.failed_login_count).toBe(0);
    const minutes = (row.locked_until!.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);

    await pause();
    const right = await signIn(request, email);
    expect(right.status()).toBe(403);
    expect(await right.text()).toContain("түгжигдсэн");
  } finally {
    await sql`update users set failed_login_count = 0, locked_until = null where email = ${email}`;
    await sql.end();
  }
});
