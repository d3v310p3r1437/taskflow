import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { announcementSchema } from "./announcements";

const base = { title: "Гарчиг", content: "Агуулга", audienceType: "all" as const };

describe("announcement schema", () => {
  it("Q-34: гарчиг 500 тэмдэгтээс хэтэрвэл татгалзана", () => {
    expect(announcementSchema.safeParse({ ...base, title: "а".repeat(501) }).success).toBe(false);
    expect(announcementSchema.safeParse({ ...base, title: "а".repeat(500) }).success).toBe(true);
  });
  it("Q-34: хоосон агуулга татгалзана", () => {
    expect(announcementSchema.safeParse({ ...base, content: "" }).success).toBe(false);
  });
  knownBug("ANN-009", "Q-34: агуулга 20 000 тэмдэгтээс хэтэрвэл татгалзана", () => {
    expect(announcementSchema.safeParse({ ...base, content: "а".repeat(20_001) }).success).toBe(false);
    expect(announcementSchema.safeParse({ ...base, content: "а".repeat(20_000) }).success).toBe(true);
  });
  knownBug("ANN-004", "Q-30: units/users аудиторитай зарлал хоосон targetIds-тэй байж болохгүй", () => {
    expect(announcementSchema.safeParse({ ...base, audienceType: "units", targetIds: [] }).success).toBe(false);
  });
});

describe("ANN-006 · дуусах огноо", () => {
  it("зөвхөн yyyy-MM-dd эсвэл хоосон", () => {
    expect(announcementSchema.safeParse({ ...base, expiresAt: "2026-11-04" }).success).toBe(true);
    expect(announcementSchema.safeParse({ ...base, expiresAt: null }).success).toBe(true);
    expect(announcementSchema.safeParse({ ...base, expiresAt: "2026-11-04T10:00" }).success).toBe(false);
    expect(announcementSchema.safeParse({ ...base, expiresAt: "abc" }).success).toBe(false);
  });
});
