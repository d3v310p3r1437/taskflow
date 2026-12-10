import { describe, it, expect } from "vitest";
import {
  MAX_DELEGATION_DAYS,
  isDelegationActive, isDelegationPast, checkDelegationInput, windowsOverlap, resolveActor, onBehalfLabel,
} from "./rules";
import { checkCloseTask, checkReturnTask, checkExtensionReviewer, checkReassignTask, canActAsGiver } from "@/lib/tasks/rules";

const W = { startsOn: "2026-12-10", endsOn: "2026-12-14", revokedAt: null };

describe("RM-04: delegation window", () => {
  it("active on both boundary days, not outside, not when revoked", () => {
    expect(isDelegationActive(W, "2026-12-09")).toBe(false);
    expect(isDelegationActive(W, "2026-12-10")).toBe(true);
    expect(isDelegationActive(W, "2026-12-14")).toBe(true);
    expect(isDelegationActive(W, "2026-12-15")).toBe(false);
    expect(isDelegationActive({ ...W, revokedAt: new Date() }, "2026-12-12")).toBe(false);
  });

  it("past = ended before today", () => {
    expect(isDelegationPast(W, "2026-12-14")).toBe(false);
    expect(isDelegationPast(W, "2026-12-15")).toBe(true);
  });

  it("input checks: no self, end ≥ start, not entirely in the past", () => {
    const base = { delegatorId: "a", delegateId: "b", startsOn: "2026-12-10", endsOn: "2026-12-12" };
    expect(checkDelegationInput(base, "2026-12-10")).toBeNull();
    expect(checkDelegationInput({ ...base, delegateId: "a" }, "2026-12-10")).toMatch(/Өөрийгөө/);
    expect(checkDelegationInput({ ...base, endsOn: "2026-12-09" }, "2026-12-01")).toMatch(/Дуусах огноо/);
    expect(checkDelegationInput(base, "2026-12-13")).toMatch(/Өнгөрсөн/);
  });

  it("overlap is inclusive", () => {
    expect(windowsOverlap(W, { startsOn: "2026-12-14", endsOn: "2026-12-20" })).toBe(true);
    expect(windowsOverlap(W, { startsOn: "2026-12-15", endsOn: "2026-12-20" })).toBe(false);
  });
});

describe("RM-04: resolveActor", () => {
  it("owner acts as themselves; substitute acts on behalf; others / conflicted are refused", () => {
    expect(resolveActor("owner", "owner", [])).toEqual({ onBehalfOf: null });
    expect(resolveActor("sub", "owner", ["owner"])).toEqual({ onBehalfOf: "owner" });
    expect(resolveActor("sub", "owner", [])).toBeNull();
    expect(resolveActor("x", "owner", ["someone-else"])).toBeNull();
    // the substitute is the other party (e.g. the task's assignee) → no
    expect(resolveActor("sub", "owner", ["owner"], "sub")).toBeNull();
  });

  it("label", () => {
    expect(onBehalfLabel("Б.Бат", "Д.Дорж")).toBe("Б.Бат (Д.Дорж-г орлон)");
    expect(onBehalfLabel("Б.Бат", null)).toBe("Б.Бат");
  });
});

describe("RM-04: task giver actions by a substitute", () => {
  const task = { assignedBy: "boss", assignedTo: "emp", status: "submitted" };

  it("substitute of the giver may close / return / decide extensions", () => {
    expect(canActAsGiver("sub", task, ["boss"])).toBe(true);
    expect(checkCloseTask("sub", task, ["boss"])).toBeNull();
    expect(checkReturnTask("sub", task, ["boss"])).toBeNull();
    expect(checkExtensionReviewer("sub", task, ["boss"])).toBeNull();
  });

  it("no chaining: substituting for someone else does not help", () => {
    expect(checkCloseTask("sub", task, ["other"])).not.toBeNull();
  });

  it("the assignee may not close their own task as the giver's substitute", () => {
    expect(checkCloseTask("emp", task, ["boss"])).not.toBeNull();
    expect(checkExtensionReviewer("emp", task, ["boss"])).not.toBeNull();
  });
});

describe("RM-04 / Q-36: reassign", () => {
  const task = { assignedBy: "boss", assignedTo: "emp", status: "in_progress" };

  it("giver, substitute or org-wide permission", () => {
    expect(checkReassignTask("boss", task, "emp2")).toBeNull();
    expect(checkReassignTask("sub", task, "emp2", { actingFor: ["boss"] })).toBeNull();
    expect(checkReassignTask("hr", task, "emp2", { orgWide: true })).toBeNull();
    expect(checkReassignTask("emp", task, "emp2")).toMatch(/Зөвхөн өгөгч/);
  });

  it("not on closed / cancelled, and the assignee must change", () => {
    expect(checkReassignTask("boss", { ...task, status: "closed" }, "emp2")).toMatch(/Хаагдсан/);
    expect(checkReassignTask("boss", { ...task, status: "cancelled" }, "emp2")).toMatch(/Хаагдсан/);
    expect(checkReassignTask("boss", task, "emp")).toMatch(/өөр байх/);
  });
});

describe("RM-04: хугацааны дээд хязгаар", () => {
  it(`${MAX_DELEGATION_DAYS} хоногоос урт орлолтыг хориглоно`, () => {
    const base = { delegatorId: "a", delegateId: "b", startsOn: "2027-01-01" };
    expect(checkDelegationInput({ ...base, endsOn: "2027-06-30" }, "2026-12-10")).toBeNull();
    expect(checkDelegationInput({ ...base, endsOn: "2027-12-31" }, "2026-12-10")).toMatch(/хэтрэхгүй/);
  });
});
