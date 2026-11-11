import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import {
  checkCompleteRequest, checkRejectRequest, shouldAutoStartOnOpen, requestAttachmentPrefix,
} from "./rules";
import { createRequestSchema, completeRequestSchema, rejectRequestSchema } from "@/lib/validators/service-requests";

const ASSIGNEE = "asg";
const row = (status: string) => ({ assigneeId: ASSIGNEE, status });
const FINAL_MSG = "Дууссан буюу татгалзсан хүсэлтэд үйлдэл хийх боломжгүй.";

describe("Q-47: хүсэлтийн төлөвийн шилжилт", () => {
  it("Q-47: new → шууд completed зөвшөөрнө", () => {
    expect(checkCompleteRequest(ASSIGNEE, row("new"))).toBeNull();
  });
  it("Q-47: new → шууд rejected зөвшөөрнө", () => {
    expect(checkRejectRequest(ASSIGNEE, row("new"))).toBeNull();
  });
  it("in_progress → completed/rejected зөвшөөрнө", () => {
    expect(checkCompleteRequest(ASSIGNEE, row("in_progress"))).toBeNull();
    expect(checkRejectRequest(ASSIGNEE, row("in_progress"))).toBeNull();
  });
  it("Q-49: терминал төлөв (completed/rejected) дахин өөрчлөгдөхгүй", () => {
    for (const s of ["completed", "rejected"]) {
      expect(checkCompleteRequest(ASSIGNEE, row(s))).toBe(FINAL_MSG);
      expect(checkRejectRequest(ASSIGNEE, row(s))).toBe(FINAL_MSG);
    }
  });
  it("зөвхөн хүлээн авагч гүйцэтгэнэ/татгалзана (эрх шалгалт төлвөөс түрүүлнэ)", () => {
    expect(checkCompleteRequest("other", row("completed"))).toBe("Зөвхөн хүлээн авагч гүйцэтгэж болно.");
    expect(checkRejectRequest("other", row("new"))).toBe("Зөвхөн хүлээн авагч татгалзаж болно.");
  });
  knownBug("REQ-003", "Q-47: хүсэлтийг нээх (GET-render) нь төлвийг өөрчлөхгүй; 'Хүлээн авлаа' товчоор л in_progress болно", () => {
    expect(shouldAutoStartOnOpen(true, "new")).toBe(false);
  });
  it("хүсэлт илгээгч нээхэд төлөв өөрчлөгдөхгүй; in_progress-д дахин шилжихгүй", () => {
    expect(shouldAutoStartOnOpen(false, "new")).toBe(false);
    expect(shouldAutoStartOnOpen(true, "in_progress")).toBe(false);
  });
});

describe("хавсралт", () => {
  it("REQ-002: зөвхөн өөрийн байгууллагын хавсралтын хавтасны URL-ыг хүлээнэ", () => {
    const p = requestAttachmentPrefix("org-1");
    expect(p).toBe("/uploads/service-requests/org-1/attachments/");
    expect("/uploads/service-requests/org-1/attachments/a.pdf".startsWith(p)).toBe(true);
    expect("/uploads/service-requests/org-2/attachments/a.pdf".startsWith(p)).toBe(false);
  });
});

describe("validators/service-requests", () => {
  const UUID = "11111111-1111-4111-8111-111111111111";
  const base = { title: "Принтер", body: "Эвдэрсэн", assigneeId: UUID, priority: "normal" as const };
  it("зөв хүсэлт", () => {
    expect(createRequestSchema.safeParse(base).success).toBe(true);
  });
  it("гарчиг ≤255, хоосон биш; priority enum", () => {
    expect(createRequestSchema.safeParse({ ...base, title: "x".repeat(256) }).success).toBe(false);
    expect(createRequestSchema.safeParse({ ...base, title: "" }).success).toBe(false);
    expect(createRequestSchema.safeParse({ ...base, priority: "high" }).success).toBe(false);
  });
  it("гүйцэтгэл/татгалзлын тэмдэглэл заавал, ≤2000", () => {
    expect(completeRequestSchema.safeParse({ completionNote: "" }).success).toBe(false);
    expect(completeRequestSchema.safeParse({ completionNote: "x".repeat(2001) }).success).toBe(false);
    expect(rejectRequestSchema.safeParse({ rejectionReason: "x".repeat(2000) }).success).toBe(true);
    expect(rejectRequestSchema.safeParse({ rejectionReason: "" }).success).toBe(false);
  });
});
