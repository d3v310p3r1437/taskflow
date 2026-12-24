import { describe, expect, it } from "vitest";
import { PETITION_STATUSES, type PetitionStatus } from "@/db/schema/petitions";
import { dueDateOf, dueSignal } from "./due-date";
import { canSeePersonal, canView, petitionActions, petitionNumber, redactPersonal, type PetitionActions, type PetitionFacts, type PetitionViewer } from "./rules";
import { reportPeriod, reportTotals } from "./report";

describe("dueDateOf", () => {
  it("calendar days, over the new year", () => {
    expect(dueDateOf("2026-12-24", 30, "calendar", new Set())).toBe("2027-01-23");
  });
  it("working days skip weekends and holidays", () => {
    expect(dueDateOf("2026-12-24", 1, "working", new Set())).toBe("2026-12-25"); // Thu → Fri
    expect(dueDateOf("2026-12-24", 2, "working", new Set())).toBe("2026-12-28"); // over the weekend
    expect(dueDateOf("2026-12-30", 2, "working", new Set(["2027-01-01"]))).toBe("2027-01-04");
    expect(dueDateOf("2026-12-26", 1, "working", new Set())).toBe("2026-12-28"); // received on a Saturday
  });
});

describe("dueSignal", () => {
  const at = (dueDate: string, status: PetitionStatus = "assigned") => dueSignal({ status, dueDate }, "2026-12-24", 3);
  it("overdue only after the last day; soon within the warning days", () => {
    expect([at("2026-12-23"), at("2026-12-24"), at("2026-12-27"), at("2026-12-28")]).toEqual(["overdue", "soon", "soon", null]);
  });
  it("an answered or rejected petition has no signal", () => {
    expect([at("2026-01-01", "answered"), at("2026-01-01", "closed"), at("2026-01-01", "rejected")]).toEqual([null, null, null]);
  });
});

const V = (o: Partial<PetitionViewer> = {}): PetitionViewer => ({ userId: "me", manage: false, register: false, inScope: false, ...o });
const P = (o: Partial<PetitionFacts> = {}): PetitionFacts => ({ status: "assigned", registeredBy: "reg", assigneeId: "emp", subjectUserId: null, ...o });
const open = (p: PetitionFacts, v: PetitionViewer) => Object.entries(petitionActions(p, v)).filter(([, ok]) => ok).map(([k]) => k as keyof PetitionActions);

describe("visibility", () => {
  it("personal data: manager, registrar of this petition, assignee — not the unit manager", () => {
    expect(canSeePersonal(P(), V({ manage: true }))).toBe(true);
    expect(canSeePersonal(P({ registeredBy: "me" }), V({ register: true }))).toBe(true);
    expect(canSeePersonal(P({ assigneeId: "me" }), V())).toBe(true);
    expect(canSeePersonal(P(), V({ register: true }))).toBe(false); // another clerk's petition
    expect(canSeePersonal(P({ registeredBy: "me" }), V())).toBe(false); // the right was taken away
    expect(canSeePersonal(P(), V({ inScope: true }))).toBe(false);
    expect(canView(P(), V({ inScope: true }))).toBe(true);
    expect(canView(P(), V())).toBe(false);
  });
  it("a unit manager does not see a petition about themselves", () => {
    expect(canView(P({ subjectUserId: "me" }), V({ inScope: true }))).toBe(false);
  });
  it("redaction blanks name, phone and address only", () => {
    const row = { citizenName: "Бат", citizenPhone: "99", citizenAddress: "УБ", subject: "Зам" };
    expect(redactPersonal(row, false)).toEqual({ citizenName: null, citizenPhone: null, citizenAddress: null, subject: "Зам" });
    expect(redactPersonal(row, true)).toBe(row);
  });
});

describe("petitionActions", () => {
  it("manager, by status", () => {
    const by = (status: PetitionStatus) => open(P({ status }), V({ manage: true, register: true }));
    expect(by("new")).toEqual(["edit", "assign", "changeDue", "reject"]);
    expect(by("in_progress")).toEqual(["edit", "assign", "changeDue", "answer", "reject"]);
    expect(by("answered")).toEqual(["close", "reopen"]);
    expect([by("closed"), by("rejected")]).toEqual([[], []]);
  });
  it("assignee starts and answers; the registrar edits only a new petition", () => {
    expect(open(P({ assigneeId: "me" }), V())).toEqual(["start", "answer"]);
    expect(open(P({ assigneeId: "me", status: "in_progress" }), V())).toEqual(["answer"]);
    expect(open(P({ status: "new", assigneeId: null, registeredBy: "me" }), V({ register: true }))).toEqual(["edit"]);
    expect(open(P({ registeredBy: "me" }), V({ register: true }))).toEqual([]);
  });
  it("a unit manager assigns and closes, a stranger does nothing", () => {
    expect(open(P(), V({ inScope: true }))).toEqual(["assign"]);
    expect(open(P({ status: "answered" }), V({ inScope: true }))).toEqual(["close", "reopen"]);
    for (const status of PETITION_STATUSES) expect(open(P({ status }), V()), status).toEqual([]);
  });
  it("nobody decides a petition about themselves; a manager can still hand it to someone else", () => {
    expect(open(P({ subjectUserId: "me", status: "in_progress" }), V({ manage: true, register: true }))).toEqual(["assign", "changeDue"]);
    expect(open(P({ subjectUserId: "me", status: "answered" }), V({ manage: true, inScope: true }))).toEqual([]);
  });
});

describe("report", () => {
  const f = (status: PetitionStatus, dueDate: string, answered?: string) =>
    ({ status, receivedAt: "2026-12-01", dueDate, answeredAt: answered ? new Date(`${answered}T23:30:00+08:00`) : null });
  it("counts, on-time share (UB day of the answer) and mean days", () => {
    expect(reportTotals([f("new", "2026-12-20"), f("assigned", "2026-12-31"), f("rejected", "2026-12-31"),
      f("answered", "2026-12-11", "2026-12-11"), f("closed", "2026-12-11", "2026-12-16")], "2026-12-24"))
      .toEqual({ total: 5, open: 2, overdue: 1, answered: 2, rejected: 1, onTimePercent: 50, averageDays: 12.5 });
    expect(reportTotals([], "2026-12-24")).toMatchObject({ total: 0, onTimePercent: null, averageDays: null });
  });
  it("periods and the number", () => {
    expect(reportPeriod(2026)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(reportPeriod(2026, 2)).toEqual({ from: "2026-04-01", to: "2026-06-30" });
    expect([petitionNumber({ seqYear: 2026, seqNo: 7 }), petitionNumber({ seqYear: 2026, seqNo: 12345 })]).toEqual(["ӨГ-2026-0007", "ӨГ-2026-12345"]);
  });
});
