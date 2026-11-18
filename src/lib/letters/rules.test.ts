import { describe, it, expect } from "vitest";
import { dedupeRecipients, normalizeReplyBody, checkRecipientCount } from "./rules";
import { sendLetterSchema } from "@/lib/validators/letters";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const base = { subject: "Захиалга", body: "Агуулга", targetType: "users" as const, targetIds: [uuid(1)] };

describe("dedupeRecipients", () => {
  it("Q-29: давхардсан хүлээн авагчийг нэг болгоно, эхнийх нь хожно, дараалал хадгална", () => {
    const r = dedupeRecipients([
      { userId: "a", targetType: "position" },
      { userId: "b", targetType: "position" },
      { userId: "a", targetType: "unit" },
    ]);
    expect(r).toEqual([
      { userId: "a", targetType: "position" },
      { userId: "b", targetType: "position" },
    ]);
  });
  it("хоосон жагсаалт", () => {
    expect(dedupeRecipients([])).toEqual([]);
  });
});

describe("sendLetterSchema", () => {
  it("зөв захидал", () => {
    expect(sendLetterSchema.safeParse(base).success).toBe(true);
  });
  it("Q-29: гарчиг ≤500, агуулга хоосон биш, хүлээн авагч ≥1", () => {
    expect(sendLetterSchema.safeParse({ ...base, subject: "x".repeat(501) }).success).toBe(false);
    expect(sendLetterSchema.safeParse({ ...base, subject: "x".repeat(500) }).success).toBe(true);
    expect(sendLetterSchema.safeParse({ ...base, body: "" }).success).toBe(false);
    expect(sendLetterSchema.safeParse({ ...base, targetIds: [] }).success).toBe(false);
  });
  it("targetType enum, id нь uuid", () => {
    expect(sendLetterSchema.safeParse({ ...base, targetType: "all" }).success).toBe(false);
    expect(sendLetterSchema.safeParse({ ...base, targetIds: ["x"] }).success).toBe(false);
  });
  it("LET-002 · Q-29/Q-34: захидлын агуулга ≤20 000 тэмдэгт", () => {
    expect(sendLetterSchema.safeParse({ ...base, body: "x".repeat(20_001) }).success).toBe(false);
    expect(sendLetterSchema.safeParse({ ...base, body: "x".repeat(20_000) }).success).toBe(true);
  });
  it("LET-002 · Q-29: хүлээн авагч ≤500 (сонголт ба нэгж/албан тушаалаас шийдвэрлэсэн тоо)", () => {
    const ids = Array.from({ length: 501 }, (_, i) => uuid(i + 1));
    expect(sendLetterSchema.safeParse({ ...base, targetIds: ids }).success).toBe(false);
    expect(checkRecipientCount(500)).toBeNull();
    expect(checkRecipientCount(501)).toMatch(/500/);
  });
});

describe("normalizeReplyBody", () => {
  it("trim хийнэ", () => {
    expect(normalizeReplyBody("  сайн  ")).toEqual({ ok: true, body: "сайн" });
  });
  it("хоосон/зөвхөн хоосон зай татгалзана", () => {
    expect(normalizeReplyBody("   ")).toEqual({ ok: false, error: "Хариуны агуулга хоосон байна." });
    expect(normalizeReplyBody("")).toEqual({ ok: false, error: "Хариуны агуулга хоосон байна." });
  });
  it("Q-34 · захидлын хариу ≤20 000 тэмдэгт", () => {
    expect(normalizeReplyBody("x".repeat(20_001)).ok).toBe(false);
    expect(normalizeReplyBody("x".repeat(20_000)).ok).toBe(true);
  });
});
