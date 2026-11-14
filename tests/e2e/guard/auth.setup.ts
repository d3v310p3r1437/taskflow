import fs from "node:fs";
import { test as setup } from "@playwright/test";
import { login } from "../helpers";
import { ALL_USERS, AUTH_DIR, statePath } from "./fixtures";
import { connect, purgeE2E } from "./flows/_db";

// One sign-in per test user, reused by every guard spec (Better-Auth rate-limits sign-ins).
setup("sign in all test users", async ({ browser }) => {
  setup.setTimeout(10 * 60_000);
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  const sql = connect();
  try { await purgeE2E(sql); } finally { await sql.end(); }
  for (const [i, user] of ALL_USERS.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 12_000));
    const ctx = await login(browser, `${user}@test.local`);
    await ctx.storageState({ path: statePath(user) });
    await ctx.close();
  }
});
