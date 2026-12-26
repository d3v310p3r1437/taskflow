/** PWA stage 3: who gets a push message, against the real dev DB. Nothing is sent: `deliver` is replaced. */
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sendPush } from "@/lib/push/send";

const ownerUrl = process.env.DATABASE_URL!;
{
  const u = new URL(ownerUrl);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
}
const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
const app = postgres(process.env.DATABASE_URL_APP!, { max: 1, onnotice: () => {} });
const T = `E2E·push ${Date.now()}`, DAY = new Date("2026-12-25T10:00:00+08:00"), NIGHT = new Date("2026-12-25T23:00:00+08:00");
let orgId = "", otherOrg = "", a = "", b = "", stranger = "";
const url = (k: string) => `https://fcm.googleapis.com/fcm/send/${encodeURIComponent(T)}-${k}`;

const user = async (org: string, k: string) => (await sql`insert into users (organization_id, last_name, first_name, email, name, is_active)
  values (${org}, ${T}, ${k}, ${`e2e.push.${Date.now()}.${k}@test.local`}, ${T}, true) returning id`)[0].id as string;
const phone = async (org: string, userId: string, k: string, expires = "2099-01-01") => {
  await sql`insert into sessions (id, user_id, organization_id, token, expires_at) values (${T + k}, ${userId}, ${org}, ${T + k}, ${expires})`;
  await sql`insert into push_subscriptions (organization_id, user_id, session_id, endpoint, p256dh, auth) values (${org}, ${userId}, ${T + k}, ${url(k)}, 'x', 'x')`;
};
const send = async (o: { userIds?: string[]; type?: string; now?: Date; fail?: Record<string, number> } = {}) => {
  const got: Record<string, Record<string, unknown>> = {};
  await sendPush({ organizationId: orgId, userIds: o.userIds ?? [a, b, stranger], type: o.type ?? "task_assigned", title: "Шинэ даалгавар", link: "/tasks/1" }, { now: o.now ?? DAY, deliver: async (t, payload) => {
    const k = t.endpoint.split("-").pop()!;
    if (o.fail?.[k]) throw Object.assign(new Error("x"), { statusCode: o.fail[k] });
    got[k] = JSON.parse(payload);
  } });
  return got;
};

beforeAll(async () => {
  [{ id: orgId }] = await sql`select id from organizations where slug = 'taskflow-demo'` as unknown as [{ id: string }];
  [{ id: otherOrg }] = await sql`select id from organizations where id <> ${orgId} order by created_at limit 1` as unknown as [{ id: string }];
  [a, b, stranger] = [await user(orgId, "a"), await user(orgId, "b"), await user(otherOrg, "s")];
});
beforeEach(async () => {
  await sql`delete from sessions where user_id in ${sql([a, b, stranger])}`;
  await sql`delete from push_preferences where user_id in ${sql([a, b, stranger])}`;
  await phone(orgId, a, "a1"); await phone(orgId, a, "a2"); await phone(orgId, b, "b1"); await phone(otherOrg, stranger, "s1");
});
afterAll(async () => { await sql`delete from users where id in ${sql([a, b, stranger])}`; await sql.end(); await app.end(); });

describe("sendPush", () => {
  it("reaches every browser of the named people of this organization, with a title, a link and a count only", async () => {
    await sql`insert into notifications (organization_id, user_id, type, title, body) values (${orgId}, ${a}, 't', 't', 'нууц'), (${orgId}, ${a}, 't', 't', 'нууц')`;
    const got = await send();
    expect(Object.keys(got).sort()).toEqual(["a1", "a2", "b1"]);
    expect(got.a1).toEqual({ title: "Шинэ даалгавар", link: "/tasks/1", unread: 2 });
    expect(got.b1.unread).toBe(0);
  });

  it("signing out (the session goes) or an expired session stops the messages", async () => {
    await sql`delete from sessions where id = ${T + "a1"}`;
    await sql`update sessions set expires_at = '2020-01-01' where id = ${T + "b1"}`;
    expect(Object.keys(await send())).toEqual(["a2"]);
    expect((await sql`select 1 from push_subscriptions where endpoint = ${url("a1")}`).length).toBe(0);
  });

  it("respects switched-off kinds and quiet time", async () => {
    await sql`insert into push_preferences (user_id, organization_id, muted, quiet_from, quiet_to) values (${a}, ${orgId}, '{tasks}', null, null)`;
    expect(Object.keys(await send())).toEqual(["b1"]);
    expect(Object.keys(await send({ type: "leave_approved" })).sort()).toEqual(["a1", "a2", "b1"]);
    expect(Object.keys(await send({ type: "leave_approved", now: NIGHT })).sort()).toEqual(["a1", "a2"]); // b keeps the default quiet night
  });

  it("forgets a browser the push service no longer knows, keeps it after a passing failure", async () => {
    expect(Object.keys(await send({ fail: { a1: 410, b1: 500 } }))).toEqual(["a2"]);
    const left = await sql`select endpoint from push_subscriptions where user_id in ${sql([a, b])} order by endpoint`;
    expect(left.map((r) => r.endpoint)).toEqual([url("a2"), url("b1")]);
  });

  it("RLS: both tables are forced and closed to another organization", async () => {
    const t = await sql`select relrowsecurity, relforcerowsecurity from pg_class where relname in ('push_subscriptions', 'push_preferences')`;
    expect(t.map((r) => [r.relrowsecurity, r.relforcerowsecurity])).toEqual([[true, true], [true, true]]);
    expect((await app`select 1 from push_subscriptions`).length).toBe(0);
    await app.begin(async (tx) => {
      await tx`select set_config('app.org_id', ${otherOrg}, true)`;
      expect((await tx`select user_id from push_subscriptions where endpoint like ${url("") + "%"}`).map((r) => r.user_id)).toEqual([stranger]);
      await expect(tx.savepoint((sp) => sp`insert into push_preferences (user_id, organization_id, muted) values (${a}, ${orgId}, '{}')`)).rejects.toThrow(/row-level security/);
    });
  });
});
