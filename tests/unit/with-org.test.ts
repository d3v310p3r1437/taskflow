import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const calls: string[] = [];
const executed: SQL[] = [];

const fakeTx = {
  execute: vi.fn(async (q: SQL) => {
    calls.push("execute");
    executed.push(q);
    return [];
  }),
  select: vi.fn(() => {
    calls.push("select");
    return "rows";
  }),
};

vi.mock("@/db", () => ({
  db: {
    transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      calls.push("begin");
      const result = await fn(fakeTx);
      calls.push("commit");
      return result;
    }),
  },
  dbSystem: { marker: "system" },
}));

const { withOrg, withOrgOrSystem } = await import("@/db/with-org");
const { db } = await import("@/db");

const ORG = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";

beforeEach(() => {
  calls.length = 0;
  executed.length = 0;
  vi.clearAllMocks();
});

describe("withOrg", () => {
  it("rejects a non-UUID organization id before opening a transaction", async () => {
    for (const bad of ["", "abc", "3f2504e0-4f89-11d3-9a0c-0305e82c330", `${ORG}'; drop table x; --`]) {
      await expect(withOrg(bad, async () => 1)).rejects.toThrow(/UUID/);
    }
    // @ts-expect-error — runtime guard for non-string input
    await expect(withOrg(null, async () => 1)).rejects.toThrow(/UUID/);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("sets app.org_id (transaction-local) first, inside the transaction, then runs fn", async () => {
    const result = await withOrg(ORG, async (tx) => (tx as unknown as typeof fakeTx).select());
    expect(result).toBe("rows");
    expect(calls).toEqual(["begin", "execute", "select", "commit"]);

    const q = new PgDialect().sqlToQuery(executed[0]);
    expect(q.sql).toBe("select set_config('app.org_id', $1, true)");
    expect(q.params).toEqual([ORG]);
  });

  it("propagates errors from fn (transaction rolls back)", async () => {
    await expect(withOrg(ORG, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(calls).toEqual(["begin", "execute"]);
  });
});

describe("withOrgOrSystem", () => {
  it("uses withOrg when an org id is given", async () => {
    await withOrgOrSystem(ORG, async () => "x");
    expect(calls[0]).toBe("begin");
  });

  it("falls back to dbSystem for a super-admin cross-org read (null)", async () => {
    const client = await withOrgOrSystem(null, async (c) => c);
    expect(client).toEqual({ marker: "system" });
    expect(db.transaction).not.toHaveBeenCalled();
  });
});
