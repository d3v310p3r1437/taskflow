import { describe, expect, it } from "vitest";
import {
  actDue, actionOverdue, actionRights, canSeeInjuries, canView, HIDDEN_REPORTER, reportActions, reporterLabel, safetyNumber,
  type ActionFacts, type ReportFacts, type SafetyViewer,
} from "./rules";
import { safetyTotals } from "./summary";

const R: ReportFacts = { status: "investigating", kind: "accident", reportedBy: "rep", investigatorId: "inv" };
const who = (userId: string, o: Partial<SafetyViewer> = {}): SafetyViewer => ({ userId, manage: false, inScope: false, ...o });
const boss = who("boss", { manage: true }), chief = who("chief", { inScope: true });
const act = (status: ActionFacts["status"], assigneeId = "emp"): ActionFacts => ({ status, assigneeId });

describe("safety rules", () => {
  it("injuries: hse:manage and the investigator only", () => {
    expect([boss, who("inv"), chief, who("rep"), who("emp")].map((v) => canSeeInjuries(R, v))).toEqual([true, true, false, false, false]);
  });

  it("a report opens to its reporter, investigator, managers and an action's assignee; not to a stranger", () => {
    expect([boss, chief, who("inv"), who("rep"), who("emp")].every((v) => canView(R, v, [act("open")]))).toBe(true);
    expect(canView(R, who("x"), [act("open")])).toBe(false);
  });

  it("an unfinished action blocks closing; finished and cancelled ones do not", () => {
    for (const s of ["open", "done", "returned"] as const) expect(reportActions(R, boss, [act("verified"), act(s)]).close, s).toBe(false);
    expect(reportActions(R, boss, [act("verified"), act("cancelled")]).close).toBe(true);
    expect(reportActions(R, who("inv"), []).close).toBe(false);
  });

  it("the investigator works on the report, the reporter only watches; a closed one is final for everybody", () => {
    expect(reportActions(R, who("inv"), [])).toEqual({ assess: false, findings: true, injuries: true, addAction: true, close: false, reject: false });
    expect(Object.values(reportActions(R, who("rep"), [])).some(Boolean)).toBe(false);
    for (const status of ["closed", "rejected"] as const) expect(Object.values(reportActions({ ...R, status }, boss, [])).some(Boolean)).toBe(false);
  });

  it("injuries only for an accident or poisoning, which are never rejected; nor is a report with actions", () => {
    expect(reportActions({ ...R, kind: "near_miss" }, boss, []).injuries).toBe(false);
    expect(reportActions({ ...R, kind: "poisoning" }, boss, [])).toMatchObject({ injuries: true, reject: false });
    expect(reportActions(R, boss, []).reject).toBe(false);
    expect(reportActions({ ...R, kind: "near_miss" }, boss, []).reject).toBe(true);
    expect(reportActions({ ...R, kind: "near_miss" }, boss, [act("cancelled")]).reject).toBe(false);
  });

  it("nobody verifies their own work, not even the manager", () => {
    expect(actionRights(act("done", "boss"), R, boss)).toEqual({ finish: false, verify: false, change: false });
    expect(actionRights(act("done"), R, boss).verify).toBe(true);
    expect(actionRights(act("done"), R, who("inv")).verify).toBe(true);
    expect(actionRights(act("done"), R, who("emp")).verify).toBe(false);
    expect(actionRights(act("returned"), R, who("emp")).finish).toBe(true);
    expect(actionRights(act("open"), { ...R, status: "closed" }, who("emp")).finish).toBe(false);
  });

  it("a hidden reporter's name goes to nobody else; an assignee sees no reporter at all", () => {
    const hidden = { ...R, hideReporter: true }, open = { ...R, hideReporter: false };
    expect([boss, chief, who("inv")].map((v) => reporterLabel(hidden, v, "Бат"))).toEqual(Array(3).fill(HIDDEN_REPORTER));
    expect(reporterLabel(hidden, who("rep"), "Бат")).toBe("Бат (бусдад нууцалсан)");
    expect(reporterLabel(open, boss, "Бат")).toBe("Бат");
    expect(reporterLabel(open, who("emp"), "Бат")).toBeNull();
  });

  it("the act is due 48 hours after the accident, across a month end", () => {
    expect(actDue({ occurredOn: "2026-12-30", occurredTime: "14:30" })).toBe("2027-01-01 14:30");
    expect(actDue({ occurredOn: "2026-12-30", occurredTime: null })).toBeNull();
  });

  it("number and overdue", () => {
    expect(safetyNumber({ seqYear: 2026, seqNo: 7 })).toBe("ХБ-2026-0007");
    expect(actionOverdue({ status: "open", dueDate: "2026-12-23" }, "2026-12-24")).toBe(true);
    expect(actionOverdue({ status: "open", dueDate: "2026-12-24" }, "2026-12-24")).toBe(false);
    expect(actionOverdue({ status: "done", dueDate: "2026-12-01" }, "2026-12-24")).toBe(false); // waiting for the check, not for the assignee
  });

  it("totals: rejected reports count only as rejected", () => {
    expect(safetyTotals([
      { kind: "poisoning", severity: "critical", status: "new" }, { kind: "near_miss", severity: "low", status: "closed" }, { kind: "unsafe_act", severity: "high", status: "rejected" },
    ])).toEqual({ total: 2, active: 1, closed: 1, rejected: 1, accidents: 1, serious: 1 });
  });
});
