import { describe, expect, it } from "vitest";
import { userFormSchema } from "./users";

describe("AUTH-006 · и-мэйл нормчлол", () => {
  it("trims and lower-cases the e-mail (Better-Auth looks it up lower-cased)", () => {
    const shape = userFormSchema.shape.email;
    expect(shape.parse("  Bat.Erdene@Example.MN ")).toBe("bat.erdene@example.mn");
  });
  it("still rejects an invalid address", () => {
    expect(userFormSchema.shape.email.safeParse("not-an-email").success).toBe(false);
  });
});
