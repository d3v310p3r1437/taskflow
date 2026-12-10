import { describe, expect, it } from "vitest";
import { z } from "zod";
import { checkFields, zodFieldErrors } from "./field-errors";

const schema = z.object({
  title: z.string().min(1, "Гарчиг оруулна уу"),
  items: z.array(z.object({ name: z.string().min(1, "Нэр хоосон") })),
  count: z.coerce.number().min(1, "Дор хаяж 1"),
});

describe("checkFields (RM-18)", () => {
  it("returns null for valid input (coercion applies)", () => {
    expect(checkFields(schema, { title: "a", items: [{ name: "x" }], count: "2" })).toBeNull();
  });

  it("keys errors like the server's fieldErrors (nested paths dotted, first message per field)", () => {
    expect(checkFields(schema, { title: "", items: [{ name: "" }], count: "0" })).toEqual({
      title: "Гарчиг оруулна уу",
      "items.0.name": "Нэр хоосон",
      count: "Дор хаяж 1",
    });
  });

  it("puts a path-less (form-level) issue under _form", () => {
    const s = z.object({ a: z.string(), b: z.string() }).refine((v) => v.a === v.b, "Таарахгүй");
    expect(checkFields(s, { a: "1", b: "2" })).toEqual({ _form: "Таарахгүй" });
  });

  it("zodFieldErrors ignores symbol path segments", () => {
    expect(zodFieldErrors([{ path: [Symbol("x"), "a"], message: "m" }])).toEqual({ a: "m" });
  });
});
