import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { windowState } from "./window";
import { publishSurveyStatusError, closeSurveyStatusError } from "./transitions";
import { surveyFormSchema } from "@/lib/validators/survey";

describe("survey window (Q-48)", () => {
  const opens = new Date("2026-01-01T00:00:00Z");
  const closes = new Date("2026-01-10T00:00:00Z");
  it("Q-48: нээгдээгүй / нээлттэй / хаагдсан", () => {
    expect(windowState(opens, closes, new Date("2025-12-31T23:59:59Z"))).toMatchObject({ notStarted: true, windowOpen: false });
    expect(windowState(opens, closes, opens).windowOpen).toBe(true);
    expect(windowState(opens, closes, closes).windowOpen).toBe(true); // closes_at-ийн мөчид нээлттэй
    expect(windowState(opens, closes, new Date("2026-01-10T00:00:01Z"))).toMatchObject({ closed: true, windowOpen: false });
  });
  it("Q-48: opens/closes NULL бол хугацаагүй", () => {
    expect(windowState(null, null, new Date()).windowOpen).toBe(true);
  });
});

describe("survey transitions (Q-49)", () => {
  it("Q-49: зөвхөн draft нийтлэгдэнэ", () => {
    expect(publishSurveyStatusError("draft")).toBeNull();
    expect(publishSurveyStatusError("published")).toBe("Зөвхөн ноорог судалгааг нийтлэх боломжтой.");
    expect(publishSurveyStatusError("closed")).not.toBeNull();
  });
  it("Q-49: published → closed зөвшөөрнө, closed хоёр дахин хаахгүй", () => {
    expect(closeSurveyStatusError("published")).toBeNull();
    expect(closeSurveyStatusError("closed")).toBe("Судалгаа аль хэдийн хаагдсан байна.");
  });
  knownBug("SURV-004", "Q-49: draft судалгааг шууд closed болгохыг хориглоно", () => {
    expect(closeSurveyStatusError("draft")).not.toBeNull();
  });
});

describe("survey form schema", () => {
  it("Q-48: closes_at нь opens_at-аас хойш байх ёстой", () => {
    const base = {
      title: "T", audienceType: "all", targetIds: [], isAnonymous: false, isMandatory: false,
      questions: [{ text: "q", type: "text", isRequired: true, options: [] }],
    };
    expect(surveyFormSchema.safeParse(base).success).toBe(true);
    const r = surveyFormSchema.safeParse({ ...base, opensAt: "2026-02-01T00:00", closesAt: "2026-01-01T00:00" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.some((i) => i.path.join(".") === "closesAt")).toBe(true);
  });
});
