import { describe, it, expect } from "vitest";
import {
  canActAsAssignee,
  checkCompleteRequest, checkRejectRequest, shouldMarkRead, requestAttachmentPrefix,
  checkAcceptRequest, canManageRequests, checkReassignRequest,
} from "./rules";
import { createRequestSchema, completeRequestSchema, rejectRequestSchema } from "@/lib/validators/service-requests";

const ASSIGNEE = "asg";
const row = (status: string) => ({ assigneeId: ASSIGNEE, requesterId: "requester-x", status });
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
    expect(checkCompleteRequest("other", row("completed"))).toBe("Зөвхөн хүлээн авагч (эсвэл түүний орлогч) гүйцэтгэж болно.");
    expect(checkRejectRequest("other", row("new"))).toBe("Зөвхөн хүлээн авагч (эсвэл түүний орлогч) татгалзаж болно.");
  });
  it("REQ-003 · Q-47: нээх нь зөвхөн read_at (хүлээн авагч, анх удаа); төлөв 'Хүлээн авлаа' товчоор", () => {
    expect(shouldMarkRead(true, null)).toBe(true);
    expect(shouldMarkRead(true, new Date())).toBe(false);
    expect(shouldMarkRead(false, null)).toBe(false);
  });
  it("Q-47: 'Хүлээн авлаа' — зөвхөн хүлээн авагч, зөвхөн new", () => {
    expect(checkAcceptRequest(ASSIGNEE, row("new"))).toBeNull();
    expect(checkAcceptRequest("other", row("new"))).toBe("Зөвхөн хүлээн авагч (эсвэл түүний орлогч) хүлээн авч болно.");
    for (const s of ["in_progress", "completed", "rejected"]) {
      expect(checkAcceptRequest(ASSIGNEE, row(s))).toBe("Зөвхөн шинэ хүсэлтийг хүлээн авна.");
    }
  });
});

describe("REQ-004 · Q-28: request:manage, хүлээн авагч солих", () => {
  const r = (status: string) => ({ assigneeId: "a", requesterId: "q", status });
  it("эрх: request:manage эсвэл *", () => {
    expect(canManageRequests(["request:manage"])).toBe(true);
    expect(canManageRequests(["*"])).toBe(true);
    expect(canManageRequests(["request:report"])).toBe(false);
  });
  it("идэвхтэй хүсэлтийг өөр хүнд шилжүүлнэ", () => {
    expect(checkReassignRequest(r("new"), "b")).toBeNull();
    expect(checkReassignRequest(r("in_progress"), "b")).toBeNull();
  });
  it("дууссан/татгалзсан, ижил хүн, илгээгч рүү — үгүй", () => {
    expect(checkReassignRequest(r("completed"), "b")).not.toBeNull();
    expect(checkReassignRequest(r("rejected"), "b")).not.toBeNull();
    expect(checkReassignRequest(r("new"), "a")).toBe("Хүсэлт аль хэдийн энэ хүнд байна.");
    expect(checkReassignRequest(r("new"), "q")).toBe("Хүсэлтийг илгээгчид нь шилжүүлэх боломжгүй.");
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

describe("RM-04: хүсэлт — орлогч", () => {
  const ASSIGNEE = "a0000000-0000-0000-0000-000000000001";
  const SUB = "a0000000-0000-0000-0000-000000000002";
  const REQUESTER = "a0000000-0000-0000-0000-000000000003";
  const row = { assigneeId: ASSIGNEE, requesterId: REQUESTER, status: "new" };

  it("идэвхтэй орлогч хүлээн авагчийн оронд хүлээн авч/гүйцэтгэж/татгалзана", () => {
    expect(checkAcceptRequest(SUB, row, [ASSIGNEE])).toBeNull();
    expect(checkCompleteRequest(SUB, { ...row, status: "in_progress" }, [ASSIGNEE])).toBeNull();
    expect(checkRejectRequest(SUB, row, [ASSIGNEE])).toBeNull();
  });

  it("орлогч биш бол хориотой", () => {
    expect(checkAcceptRequest(SUB, row, [])).not.toBeNull();
    expect(checkAcceptRequest(SUB, row, ["a0000000-0000-0000-0000-000000000099"])).not.toBeNull();
  });

  it("ашиг сонирхлын зөрчил: орлогч өөрийн илгээсэн хүсэлтийг шийдэхгүй", () => {
    expect(canActAsAssignee(REQUESTER, row, [ASSIGNEE])).toBe(false);
    expect(checkCompleteRequest(REQUESTER, { ...row, status: "in_progress" }, [ASSIGNEE])).not.toBeNull();
  });
});
