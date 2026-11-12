import fs from "node:fs";
import postgres from "postgres";
import { expect, test } from "@playwright/test";

// Calls server actions directly, the way a forged client would (Next-Action header + JSON args).
function actionId(file: string, name: string): string {
  type Ref = { exportedName?: string; filename?: string };
  const m = JSON.parse(fs.readFileSync(".next/server/server-reference-manifest.json", "utf8")) as {
    node: Record<string, Ref & { workers: Record<string, Ref> }>;
  };
  // Next <=16.2 kept filename/exportedName per worker; 16.4+ keeps them on the entry.
  const is = (r: Ref) => r.exportedName === name && r.filename === file;
  for (const [id, v] of Object.entries(m.node)) {
    if (is(v) || Object.values(v.workers).some(is)) return id;
  }
  throw new Error(`action ${file}#${name} not in manifest (build first)`);
}

async function orgAId(): Promise<string> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    const [org] = await sql`select id from organizations where slug = 'taskflow-demo'`;
    return org.id as string;
  } finally {
    await sql.end();
  }
}

test("SEC-001: getUnitTypes rejects a forged session cookie", async ({ request }) => {
  const res = await request.post("/units", {
    headers: {
      "Next-Action": actionId("src/server/actions/unit-types.ts", "getUnitTypes"),
      "Content-Type": "text/plain;charset=UTF-8",
      Accept: "text/x-component",
      Cookie: "better-auth.session_token=fake",
    },
    data: JSON.stringify([await orgAId()]),
    maxRedirects: 0,
  });
  // Correct behaviour: no data for an unauthenticated caller (redirect/401/error payload).
  const body = await res.text();
  expect(res.status() === 200 && /"name"/.test(body)).toBe(false);
});

test("no session cookie at all is redirected to /login", async ({ request }) => {
  const res = await request.post("/units", {
    headers: {
      "Next-Action": actionId("src/server/actions/unit-types.ts", "getUnitTypes"),
      "Content-Type": "text/plain;charset=UTF-8",
    },
    data: JSON.stringify([await orgAId()]),
    maxRedirects: 0,
  });
  expect([302, 303, 307, 308]).toContain(res.status());
  expect(res.headers()["location"] ?? "").toContain("/login");
});
