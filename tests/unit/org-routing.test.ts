import { describe, expect, it } from "vitest";
import { asOrg, createOrgRoutedClient } from "@/db/org-routing";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";

/** Minimal stand-in for a postgres-js client: records which pool ran each query. */
function fakeClient(name: string, log: string[]) {
  const c = {
    options: { parsers: {} as Record<string, unknown>, serializers: {} as Record<string, unknown> },
    unsafe(query: string) {
      log.push(`${name}:${query}`);
      const rows = [{ pool: name }];
      return Object.assign(Promise.resolve(rows), { values: () => Promise.resolve([[name]]) });
    },
    begin(fn: (tx: unknown) => unknown) {
      log.push(`${name}:begin`);
      return Promise.resolve(fn(c));
    },
    end: async () => {},
  };
  return c;
}

function setup(resolver: (() => Promise<string | null>) | null) {
  const log: string[] = [];
  const bare = fakeClient("bare", log);
  bare.options.parsers["1184"] = "transparent";
  const made: string[] = [];
  const client = createOrgRoutedClient({
    bare: bare as never,
    system: fakeClient("sys", log) as never,
    makePool: (org) => { made.push(org); return fakeClient(org.slice(0, 1), log) as never; },
    resolveOrgId: () => resolver,
  }) as unknown as ReturnType<typeof fakeClient>;
  return { client, log, made };
}

describe("org routing (RM-07 / D-52)", () => {
  it("routes to the session organization's pool, created once", async () => {
    const { client, log, made } = setup(async () => ORG_A);
    await client.unsafe("q1");
    await client.unsafe("q2");
    expect(log).toEqual(["1:q1", "1:q2"]);
    expect(made).toEqual([ORG_A]);
  });

  it("copies drizzle's parsers onto new pools", async () => {
    const log: string[] = [];
    const bare = fakeClient("bare", log);
    bare.options.parsers["1184"] = "transparent";
    let pool: ReturnType<typeof fakeClient> | null = null;
    const client = createOrgRoutedClient({
      bare: bare as never,
      system: fakeClient("sys", log) as never,
      makePool: () => (pool = fakeClient("p", log)) as never,
      resolveOrgId: () => async () => ORG_A,
    }) as unknown as ReturnType<typeof fakeClient>;
    await client.unsafe("q");
    expect(pool!.options.parsers["1184"]).toBe("transparent");
  });

  it("asOrg overrides the session (timers, explicit org)", async () => {
    const { client, log } = setup(async () => ORG_A);
    await asOrg(ORG_B, () => client.unsafe("q"));
    expect(log).toEqual(["2:q"]);
  });

  it("no session / resolver throws → bare pool (fail like today)", async () => {
    const a = setup(async () => null);
    await a.client.unsafe("q");
    expect(a.log).toEqual(["bare:q"]);
    const b = setup(async () => { throw new Error("headers() outside a request"); });
    await b.client.unsafe("q");
    expect(b.log).toEqual(["bare:q"]);
    const c = setup(null);
    await c.client.unsafe("q");
    expect(c.log).toEqual(["bare:q"]);
  });

  it("queries made while resolving go to the bare pool (no deadlock / recursion)", async () => {
    const log: string[] = [];
    const bare = fakeClient("bare", log);
    const client: ReturnType<typeof fakeClient> = createOrgRoutedClient({
      bare: bare as never,
      system: fakeClient("sys", log) as never,
      makePool: () => fakeClient("org", log) as never,
      resolveOrgId: () => async () => {
        await client.unsafe("lookup"); // the resolver's own query
        return ORG_A;
      },
    }) as unknown as ReturnType<typeof fakeClient>;
    await client.unsafe("q");
    expect(log).toEqual(["bare:lookup", "org:q"]);
  });

  it("transactions and .values() follow the same routing", async () => {
    const { client, log } = setup(async () => ORG_B);
    await client.begin(async () => {});
    expect(await (client.unsafe("v") as unknown as { values: () => Promise<unknown> }).values()).toEqual([["2"]]);
    expect(log).toEqual(["2:begin", "2:v"]);
  });

  it("a super-admin request uses the owner (system) pool", async () => {
    const { client, log, made } = setup(async () => "system");
    await client.unsafe("q");
    expect(log).toEqual(["sys:q"]);
    expect(made).toEqual([]);
  });

  it("rejects a non-UUID organization id", () => {
    expect(() => asOrg("not-a-uuid", () => 1)).toThrow();
  });
});
