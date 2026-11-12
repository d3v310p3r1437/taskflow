import { describe, it, expect } from "vitest";
import { actionErrorMessage } from "./types";

describe("actionErrorMessage (SEC-005: FORBIDDEN нуугдахгүй, дотоод алдаа ил гарахгүй)", () => {
  it("AuthError-ийн Монгол мессежийг хэрэглэгчид дамжуулна", () => {
    const err = new Error("Super-admin хэрэглэгчийг зөвхөн super-admin өөрчилнө.");
    err.name = "AuthError";
    expect(actionErrorMessage(err)).toBe("Super-admin хэрэглэгчийг зөвхөн super-admin өөрчилнө.");
  });
  it("бусад алдааны дотоод мессежийг буцаахгүй", () => {
    expect(actionErrorMessage(new Error('duplicate key value violates unique constraint "x"'))).toBe(
      "Алдаа гарлаа. Дахин оролдоно уу.",
    );
    expect(actionErrorMessage("boom", "Өөр мессеж")).toBe("Өөр мессеж");
  });
});
