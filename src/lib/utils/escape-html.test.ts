import { describe, expect, it } from "vitest";
import { escapeHtml } from "./escape-html";

describe("escapeHtml (QUIZ-011)", () => {
  it("HTML тусгай тэмдэгтийг escape хийнэ", () => {
    expect(escapeHtml(`<img src=x onerror="alert('1')">&`)).toBe(
      "&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;",
    );
  });
  it("Кирилл текст, тоо, null-ийг хэвээр/хоосон болгоно", () => {
    expect(escapeHtml("Тест №1")).toBe("Тест №1");
    expect(escapeHtml(85)).toBe("85");
    expect(escapeHtml(null)).toBe("");
  });
});
