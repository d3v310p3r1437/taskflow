import { describe, expect, it } from "vitest";
import { dateProblem, isReportOverdue, tripActions, type TripFacts } from "./rules";
import { createTripSchema, reviewTripSchema } from "@/lib/validators/trips";

const TODAY = "2026-12-23";
const trip = (o: Partial<TripFacts> = {}): TripFacts => ({ status: "pending", requestedBy: "req", startDate: "2026-12-25", endDate: "2026-12-27", memberIds: ["m1", "m2"], ...o });
const manager = { userId: "boss", managesAll: true };
const can = (t: TripFacts, v = manager) => tripActions(t, v, TODAY);

describe("tripActions", () => {
  it("only a manager of every member reviews, also an own trip; a plain party never", () => {
    expect(can(trip()).review).toBe(true);
    expect(can(trip(), { userId: "boss", managesAll: false }).review).toBe(false);
    expect(can(trip(), { userId: "m1", managesAll: true }).review).toBe(true);
    expect(can(trip(), { userId: "req", managesAll: true }).review).toBe(true);
    expect(can(trip(), { userId: "m1", managesAll: false }).review).toBe(false);
    expect(can(trip(), { userId: "req", managesAll: false }).review).toBe(false);
    expect(can(trip({ status: "approved" })).review).toBe(false);
  });
  it("requester cancels until the start, manager also later, nobody after the report", () => {
    const req = { userId: "req", managesAll: false };
    expect(can(trip(), req).cancel).toBe(true);
    expect(can(trip({ status: "approved" }), req).cancel).toBe(true);
    expect(can(trip({ status: "approved", startDate: TODAY }), req).cancel).toBe(false);
    expect(can(trip({ status: "approved", startDate: TODAY })).cancel).toBe(true);
    expect(can(trip({ status: "reported" })).cancel).toBe(false);
    expect(can(trip()).cancel).toBe(false); // a manager rejects a pending request instead
    expect(can(trip(), { userId: "m1", managesAll: false }).cancel).toBe(false);
  });
  it("a party reports from the last day on", () => {
    const m = { userId: "m1", managesAll: false };
    expect(can(trip({ status: "approved" }), m).report).toBe(false);
    expect(can(trip({ status: "approved", startDate: "2026-12-20", endDate: TODAY }), m).report).toBe(true);
    expect(can(trip({ status: "approved", startDate: "2026-12-20", endDate: TODAY })).report).toBe(false);
  });
  it("report is overdue after three days", () => {
    expect(isReportOverdue({ status: "approved", endDate: "2026-12-20" }, TODAY)).toBe(false);
    expect(isReportOverdue({ status: "approved", endDate: "2026-12-19" }, TODAY)).toBe(true);
    expect(isReportOverdue({ status: "reported", endDate: "2026-12-01" }, TODAY)).toBe(false);
  });
});

describe("dates and input", () => {
  it("limits back-dating and length", () => {
    expect(dateProblem("2026-11-23", "2026-11-24", TODAY)).toBeNull();
    expect(dateProblem("2026-11-22", "2026-11-24", TODAY)?.field).toBe("startDate");
    expect(dateProblem("2027-01-01", "2027-03-31", TODAY)).toBeNull();
    expect(dateProblem("2027-01-01", "2027-04-01", TODAY)?.field).toBe("endDate");
  });
  const id = "11111111-1111-4111-8111-111111111111";
  const base = { destination: "Дархан", purpose: "Шалгалт", startDate: "2026-12-25", endDate: "2026-12-26", transport: "car", memberIds: [id, id] };
  it("empty cost is absent, not zero; members are de-duplicated", () => {
    const r = createTripSchema.parse({ ...base, costAmount: "", costNote: "" });
    expect(r.costAmount).toBeUndefined();
    expect(r.costNote).toBeUndefined();
    expect(r.memberIds).toEqual([id]);
    expect(createTripSchema.parse({ ...base, costAmount: "150000" }).costAmount).toBe(150000);
  });
  it("rejects impossible dates, no members and a rejection without a reason", () => {
    expect(createTripSchema.safeParse({ ...base, startDate: "2026-02-31" }).success).toBe(false);
    expect(createTripSchema.safeParse({ ...base, endDate: "2026-12-24" }).success).toBe(false);
    expect(createTripSchema.safeParse({ ...base, memberIds: [] }).success).toBe(false);
    expect(reviewTripSchema.safeParse({ id, decision: "rejected", note: " " }).success).toBe(false);
  });
});
