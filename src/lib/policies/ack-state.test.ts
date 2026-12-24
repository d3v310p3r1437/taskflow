import { describe, expect, it } from "vitest";
import { ackState, currentVersion, needsAck, requiredVersion, upcomingVersion, type AckInput, type VersionFact } from "./ack-state";

const TODAY = "2026-12-24";
const v = (versionNo: number, o: Partial<VersionFact> = {}): VersionFact =>
  ({ id: `v${versionNo}`, versionNo, requiresAck: true, effectiveDate: "2026-12-20", publishedOn: "2026-12-20", ...o });
const state = (versions: VersionFact[], acked: string[] = [], o: Partial<AckInput> = {}) =>
  ackState({ versions, ackedVersionIds: new Set(acked), since: "2026-01-01", ackDays: 7, onLeave: false, today: TODAY, ...o });

describe("ackState", () => {
  it("a new version asks again", () => {
    expect(state([v(1)], ["v1"]).status).toBe("acked");
    expect(state([v(1), v(2)], ["v1"])).toEqual({ status: "pending", dueDate: "2026-12-27" });
  });
  it("a version without re-acknowledgement keeps the earlier one, and reading it counts for the older one", () => {
    const vs = [v(1), v(2, { requiresAck: false })];
    expect(state(vs, ["v1"]).status).toBe("acked");
    expect(state(vs).status).toBe("pending");
    expect(state(vs, ["v2"]).status).toBe("acked");
    expect(state([v(1, { requiresAck: false })]).status).toBe("not_required");
  });
  it("a future or draft version asks nothing yet", () => {
    const vs = [v(1), v(2, { effectiveDate: "2027-01-01" }), v(3, { publishedOn: null })];
    expect(currentVersion(vs, TODAY)?.id).toBe("v1");
    expect(requiredVersion(vs, TODAY)?.id).toBe("v1");
    expect(upcomingVersion(vs, TODAY)?.id).toBe("v2");
    expect(upcomingVersion([v(1), v(2, { effectiveDate: "2027-01-01" }), v(3)], TODAY)).toBeNull();
    expect(state(vs, ["v1"]).status).toBe("acked");
    expect(state(vs, ["v1"], { today: "2027-01-01" }).status).toBe("pending");
    expect(state([v(1, { publishedOn: null })]).status).toBe("not_required");
  });
  it("the deadline runs from the latest of effective, published and joined; the due day itself is in time", () => {
    const old = [v(1, { effectiveDate: "2026-01-01", publishedOn: "2026-02-01" })];
    expect(state(old)).toEqual({ status: "overdue", dueDate: "2026-02-08" });
    expect(state(old, [], { since: "2026-12-23" })).toEqual({ status: "pending", dueDate: "2026-12-30" });
    expect(state(old, [], { since: "2026-12-17" }).status).toBe("pending");
    expect(state(old, [], { since: "2026-12-16" }).status).toBe("overdue");
  });
  it("a person on leave is not overdue but still has to acknowledge", () => {
    const s = state([v(1, { publishedOn: "2026-02-01", effectiveDate: "2026-02-01" })], [], { onLeave: true });
    expect(s.status).toBe("on_leave");
    expect(needsAck(s.status)).toBe(true);
    expect(needsAck("acked")).toBe(false);
  });
});
