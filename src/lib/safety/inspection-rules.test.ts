import { describe, expect, it } from "vitest";
import { ANSWER_REQUIRED, answerProblems, bySection, canInspect, canInspectUnit, canViewInspection, inspectionRights, NOTE_REQUIRED, scoreOf } from "./inspection-rules";
import { checklistSchema } from "@/lib/validators/safety-inspections";

const NONE = { manage: false, unitIds: new Set<string>() }, BOSS = { ...NONE, manage: true }, INSPECTOR = { ...NONE, inspect: true }, CHIEF = { ...NONE, unitIds: new Set(["u1"]) };
const draft = { status: "draft" as const, inspectorId: "me", orgUnitId: "u1" }, finished = { ...draft, status: "finished" as const };

describe("inspections (MP-22 B)", () => {
  it("who inspects where", () => {
    expect([NONE, BOSS, INSPECTOR, CHIEF].map(canInspect)).toEqual([false, true, true, true]);
    expect([CHIEF, INSPECTOR].map((a) => canInspectUnit(a, "u2"))).toEqual([false, true]);
    expect(canInspectUnit(CHIEF, null)).toBe(false);
  });

  it("a draft is seen by the inspector and hse:manage; a finished one also by the unit's manager", () => {
    expect([NONE, BOSS, INSPECTOR, CHIEF].map((a) => canViewInspection(draft, a, "x"))).toEqual([false, true, false, false]);
    expect([NONE, BOSS, INSPECTOR, CHIEF].map((a) => canViewInspection(finished, a, "x"))).toEqual([false, true, false, true]);
    expect(canViewInspection({ ...finished, orgUnitId: "u2" }, CHIEF, "x")).toBe(false);
    expect(canViewInspection(draft, NONE, "me")).toBe(true);
  });

  it("only the inspector fills it in; finished is final", () => {
    expect(inspectionRights(draft, BOSS, "x")).toEqual({ edit: false, discard: true, addAction: false });
    expect(inspectionRights(draft, INSPECTOR, "me")).toEqual({ edit: true, discard: true, addAction: false });
    expect(inspectionRights(finished, INSPECTOR, "me")).toEqual({ edit: false, discard: false, addAction: true });
    expect(inspectionRights(finished, INSPECTOR, "x").addAction).toBe(false);
  });

  it("every question needs an answer and every «Үгүй» a note", () => {
    expect(answerProblems([
      { id: "a", answer: "yes", note: null }, { id: "b", answer: null, note: "x" }, { id: "c", answer: "no", note: "  " }, { id: "d", answer: "no", note: "Хаалтгүй" }, { id: "e", answer: "na", note: null },
    ])).toEqual({ b: ANSWER_REQUIRED, c: NOTE_REQUIRED });
  });

  it("score leaves out «Хамаарахгүй»", () => {
    const s = (...v: (string | null)[]) => scoreOf(v.map((answer) => ({ answer })));
    expect(s("yes", "yes", "no", "na")).toEqual({ yes: 2, no: 1, na: 1, percent: 67 });
    expect(s("na", null).percent).toBeNull();
  });

  it("sections keep the order", () => {
    expect(bySection([{ section: "А", n: 1 }, { section: "А", n: 2 }, { section: "", n: 3 }]).map((g) => [g.section, g.rows.length])).toEqual([["А", 2], ["", 1]]);
  });

  it("a check sheet needs a name and at least one question; empty rows are dropped", () => {
    const parse = (sections: unknown) => checklistSchema.safeParse({ title: "Агуулах", sections });
    expect(parse([{ title: "", questions: ["", "  "] }]).success).toBe(false);
    const ok = parse([{ title: " Гал ", questions: ["Гал унтраагуур бүтэн үү?", " "] }, { title: "Хоосон", questions: [""] }]);
    expect(ok.success && ok.data.sections).toEqual([{ title: "Гал", questions: ["Гал унтраагуур бүтэн үү?"] }]);
  });
});
