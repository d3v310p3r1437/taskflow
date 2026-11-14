import { describe, expect, it } from "vitest";
import { STALE_STATE_MESSAGE, StaleStateError, expectTransitioned, isStaleStateError } from "./state-guard";
import { actionErrorMessage } from "@/server/actions/types";

describe("state guard", () => {
  it("returns the first updated row", () => {
    expect(expectTransitioned([{ id: "a" }, { id: "b" }])).toEqual({ id: "a" });
  });
  it("throws a user-facing StaleStateError when nothing was updated", () => {
    expect(() => expectTransitioned([])).toThrow(StaleStateError);
    try { expectTransitioned([]); } catch (e) {
      expect(isStaleStateError(e)).toBe(true);
      expect(actionErrorMessage(e)).toBe(STALE_STATE_MESSAGE);
    }
  });
  it("custom message passes through actionErrorMessage", () => {
    expect(actionErrorMessage(new StaleStateError("Аль хэдийн шийдвэрлэгдсэн."))).toBe("Аль хэдийн шийдвэрлэгдсэн.");
  });
  it("other errors stay generic", () => {
    expect(actionErrorMessage(new Error("pg: deadlock"))).toBe("Алдаа гарлаа. Дахин оролдоно уу.");
  });
});

describe("unchangedSince", () => {
  it("binds the timestamp as an ISO string, never a raw Date (postgres-js)", async () => {
    const { unchangedSince } = await import("./state-guard");
    const { PgDialect } = await import("drizzle-orm/pg-core");
    const { performanceEvaluations } = await import("@/db/schema");
    const q = new PgDialect().sqlToQuery(unchangedSince(performanceEvaluations.updatedAt, new Date("2026-11-14T02:00:00.123Z")));
    expect(q.params).toEqual(["2026-11-14T02:00:00.123Z"]);
    expect(q.sql).toContain("::timestamptz");
  });
});
