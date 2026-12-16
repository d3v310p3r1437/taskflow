import { describe, it, expect, vi, beforeEach } from "vitest";
import { MODULE_KEYS, type ModuleKey } from "@/lib/modules/registry";

// ── db stub: select().from().where() → дараалсан хариу ─────────
const q = vi.hoisted(() => ({ results: [] as unknown[][], tx: vi.fn() }));
vi.mock("@/db", () => {
  const select = () => {
    const chain = { from: () => chain, where: () => Promise.resolve(q.results.shift() ?? []) };
    return chain;
  };
  return { db: { select, transaction: q.tx } };
});
vi.mock("@/db/with-org", () => ({ withOrg: async () => [{ userId: "u1", employeeId: "e1" }] }));

const m = vi.hoisted(() => ({ buildResolver: vi.fn(), getOrgModulesSystem: vi.fn() }));
vi.mock("./metrics", () => ({ buildUsersMetricResolver: m.buildResolver }));
vi.mock("@/lib/modules/state-system", () => ({ getOrgModulesSystem: m.getOrgModulesSystem }));

import { computeBadgesForUsers } from "./compute";
import { badgeMetricEnabled } from "./metric-defs";

const without = (...off: ModuleKey[]): ReadonlySet<ModuleKey> =>
  new Set(MODULE_KEYS.filter((k) => !off.includes(k)));

describe("badgeMetricEnabled (RM-23 sourceModule)", () => {
  it("эх модуль унтраалттай метрик идэвхгүй; эх модульгүй (tenure) үргэлж идэвхтэй", () => {
    expect(badgeMetricEnabled("quiz_passed_count", without("quiz"))).toBe(false);
    expect(badgeMetricEnabled("quiz_passed_count", without("feed"))).toBe(true);
    expect(badgeMetricEnabled("kudos_given", without("feed"))).toBe(false);
    expect(badgeMetricEnabled("tenure_years", without(...MODULE_KEYS))).toBe(true);
  });
  it("survey_review_count: surveys + review360 хоёулаа унтарсан үед л идэвхгүй", () => {
    expect(badgeMetricEnabled("survey_review_count", without("surveys"))).toBe(true);
    expect(badgeMetricEnabled("survey_review_count", without("surveys", "review360"))).toBe(false);
  });
});

describe("computeBadgesForUsers × disabled source module", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    q.results = [
      // 1. defs
      [
        { id: "d-quiz", metricSource: "auto", autoMetric: "quiz_passed_count" },
        { id: "d-tenure", metricSource: "auto", autoMetric: "tenure_years" },
      ],
      // 2. tiers
      [
        { badgeDefinitionId: "d-quiz", tierLevel: 1, thresholdValue: "1" },
        { badgeDefinitionId: "d-tenure", tierLevel: 1, thresholdValue: "1" },
      ],
      // 5. existing: quiz цол tier 2-той
      [{ id: "eb1", userId: "u1", badgeDefinitionId: "d-quiz", tierLevel: 2, currentValue: "7" }],
    ];
    m.buildResolver.mockResolvedValue((_u: string, metric: string) => (metric === "quiz_passed_count" ? 0 : 3));
    q.tx.mockResolvedValue(undefined);
  });

  it("quiz унтраалттай: quiz метрик тооцоологдохгүй, байгаа tier хөндөгдөхгүй", async () => {
    m.getOrgModulesSystem.mockResolvedValue(without("quiz"));
    let written: { tx: unknown } | null = null;
    const inserts: unknown[] = [];
    const updates: unknown[] = [];
    q.tx.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => {
      const tx = {
        insert: () => ({ values: (v: unknown) => { inserts.push(v); return { onConflictDoNothing: async () => {} }; } }),
        update: () => ({ set: (v: unknown) => { updates.push(v); return { where: async () => {} }; } }),
      };
      written = { tx };
      await fn(tx);
    });
    await computeBadgesForUsers("org-1", ["u1"]);
    const needed = m.buildResolver.mock.calls[0][1] as Set<string>;
    expect([...needed]).toEqual(["tenure_years"]);
    expect(written).not.toBeNull(); // tenure шинэ цол бичигдэнэ
    expect(JSON.stringify(inserts)).not.toContain("d-quiz");
    expect(updates).toEqual([]); // quiz цолны tier хэвээр
  });

  it("бүх эх модуль унтраалттай үед зөвхөн эх модульгүй метрикүүд тооцоологдоно", async () => {
    m.getOrgModulesSystem.mockResolvedValue(without(...MODULE_KEYS));
    await computeBadgesForUsers("org-1", ["u1"]);
    expect([...(m.buildResolver.mock.calls[0][1] as Set<string>)]).toEqual(["tenure_years"]);
  });

  it("бүгд асаалттай: хоёр метрик хоёулаа тооцоологдоно", async () => {
    m.getOrgModulesSystem.mockResolvedValue(without());
    await computeBadgesForUsers("org-1", ["u1"]);
    expect(new Set(m.buildResolver.mock.calls[0][1] as Set<string>)).toEqual(new Set(["quiz_passed_count", "tenure_years"]));
  });
});
