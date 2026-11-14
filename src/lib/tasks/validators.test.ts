import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  createTasksSchema, requestExtensionSchema, closeTaskSchema, reviewExtensionSchema, submitTaskSchema,
} from "@/lib/validators/tasks";

const UUID = "11111111-1111-4111-8111-111111111111";
const base = { title: "Тайлан бэлтгэх", priority: "normal" as const, assigneeIds: [UUID] };

// 2026-11-11 10:00 Улаанбаатар (UTC+8) = 02:00Z
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-11T02:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

describe("createTasksSchema", () => {
  it("зөв оролт, due-гүй", () => {
    expect(createTasksSchema.safeParse(base).success).toBe(true);
  });
  it("хоосон гарчиг/авагчгүй/буруу priority татгалзана", () => {
    expect(createTasksSchema.safeParse({ ...base, title: "" }).success).toBe(false);
    expect(createTasksSchema.safeParse({ ...base, assigneeIds: [] }).success).toBe(false);
    expect(createTasksSchema.safeParse({ ...base, priority: "low" }).success).toBe(false);
  });
  it("Q-51: өнгөрсөн огноо татгалзана, ирээдүй огноо зөвшөөрнө", () => {
    expect(createTasksSchema.safeParse({ ...base, dueDate: "2026-11-09" }).success).toBe(false);
    expect(createTasksSchema.safeParse({ ...base, dueDate: "2026-11-20" }).success).toBe(true);
  });
  it("буруу огноо татгалзана", () => {
    expect(createTasksSchema.safeParse({ ...base, dueDate: "abc" }).success).toBe(false);
  });
  it("TASK-009 · Q-51: хугацаа = тухайн өдрийн 23:59:59 UB — өнөөдрийн огноог зөвшөөрнө", () => {
    expect(createTasksSchema.safeParse({ ...base, dueDate: "2026-11-11" }).success).toBe(true);
  });
  it("TASK-009 · Q-51: өдрийн хил UB-ээр (UTC-ээр биш)", () => {
    vi.setSystemTime(new Date("2026-11-11T15:30:00Z")); // UB 23:30 — still 11-11
    expect(createTasksSchema.safeParse({ ...base, dueDate: "2026-11-11" }).success).toBe(true);
    vi.setSystemTime(new Date("2026-11-11T16:30:00Z")); // UB 00:30 on 11-12
    expect(createTasksSchema.safeParse({ ...base, dueDate: "2026-11-11" }).success).toBe(false);
  });
  it("TASK-009 · огноо зөвхөн yyyy-MM-dd (цагтай утга биш)", () => {
    expect(createTasksSchema.safeParse({ ...base, dueDate: "2026-11-20T10:00" }).success).toBe(false);
  });
});

describe("requestExtensionSchema", () => {
  const ext = { taskId: UUID, reason: "Хугацаа дутлаа" };
  it("ирээдүй огноо зөвшөөрнө, өнгөрсөн татгалзана", () => {
    expect(requestExtensionSchema.safeParse({ ...ext, newDueDate: "2026-11-20" }).success).toBe(true);
    expect(requestExtensionSchema.safeParse({ ...ext, newDueDate: "2026-11-01" }).success).toBe(false);
  });
  it("шалтгаан заавал", () => {
    expect(requestExtensionSchema.safeParse({ ...ext, reason: "", newDueDate: "2026-11-20" }).success).toBe(false);
  });
  it("TASK-009 · Q-51: сунгалтын шинэ хугацаа өнөөдөр (өдрийн төгсгөл) байж болно", () => {
    expect(requestExtensionSchema.safeParse({ ...ext, newDueDate: "2026-11-11" }).success).toBe(true);
  });
});

describe("closeTaskSchema / reviewExtensionSchema / submitTaskSchema", () => {
  it("одны үнэлгээ 1..5 бүхэл", () => {
    const ok = (n: unknown) => closeTaskSchema.safeParse({ taskId: UUID, starRating: n }).success;
    expect(ok(1)).toBe(true);
    expect(ok("5")).toBe(true);
    expect(ok(0)).toBe(false);
    expect(ok(6)).toBe(false);
    expect(ok(2.5)).toBe(false);
  });
  it("шийдвэр зөвхөн approved/rejected", () => {
    expect(reviewExtensionSchema.safeParse({ requestId: UUID, action: "approved" }).success).toBe(true);
    expect(reviewExtensionSchema.safeParse({ requestId: UUID, action: "pending" }).success).toBe(false);
  });
  it("биелэлтийн тэмдэглэл заавал", () => {
    expect(submitTaskSchema.safeParse({ taskId: UUID, note: "" }).success).toBe(false);
    expect(submitTaskSchema.safeParse({ taskId: UUID, note: "Хийлээ" }).success).toBe(true);
  });
});

describe("attachmentUrl (task хавсралт — зөвхөн серверт хуулсан tasks/ файл)", () => {
  const FILE = "33333333-3333-4333-8333-333333333333";
  const ok = `/uploads/tasks/${UUID}/${FILE}.pdf`;
  it("хоосон / тохирох хэлбэр зөвшөөрнө", () => {
    expect(createTasksSchema.safeParse({ ...base, attachmentUrl: "" }).success).toBe(true);
    expect(createTasksSchema.safeParse({ ...base, attachmentUrl: ok }).success).toBe(true);
    expect(submitTaskSchema.safeParse({ taskId: UUID, note: "x", attachmentUrl: ok }).success).toBe(true);
  });
  it("гадаад / өөр модуль / traversal линкийг татгалзана", () => {
    for (const u of [
      "https://evil.example/login", "javascript:alert(1)", `/uploads/chat/${UUID}/${FILE}.pdf`,
      `/uploads/tasks/${UUID}/../${FILE}.pdf`, `/uploads/tasks/${UUID}/${FILE}.pdf?x=1`, `//evil/${FILE}.pdf`,
    ]) {
      expect(createTasksSchema.safeParse({ ...base, attachmentUrl: u }).success, u).toBe(false);
      expect(submitTaskSchema.safeParse({ taskId: UUID, note: "x", attachmentUrl: u }).success, u).toBe(false);
    }
  });
});

describe("TASK-009 · байхгүй огноо", () => {
  it("2026-02-31 татгалзана", () => {
    vi.setSystemTime(new Date("2026-01-10T02:00:00Z"));
    expect(createTasksSchema.safeParse({ ...base, dueDate: "2026-02-31" }).success).toBe(false);
  });
});
