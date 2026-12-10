import { describe, it, expect } from "vitest";
import {
  checkSubmitTask, checkReopenTask, canTransitionTask, autoStartStatus, checkReturnTask, checkCloseTask, checkCancelTask,
  checkRequestExtension, checkExtensionPending, checkExtensionReviewer, checkApprovedExtensionDate,
  hasOrgWideAssignPermission, isTaskParty, hasTaskOverviewPermission, findOutOfScopeAssignees,
  formatDueSoonRemaining,
} from "./rules";

const ASSIGNER = "boss";
const ASSIGNEE = "emp";
const t = (status: string) => ({ assignedBy: ASSIGNER, assignedTo: ASSIGNEE, status });

describe("Q-44/Q-49: даалгаврын төлөв шилжилт", () => {
  it("Q-44: in_progress нь авто (сунгалтын хүсэлт new-оос) — тусдаа эхлүүлэх үйлдэл байхгүй", () => {
    expect(autoStartStatus("new")).toBe("in_progress");
    for (const s of ["in_progress", "returned", "submitted", "closed"]) expect(autoStartStatus(s)).toBeNull();
  });

  it("Q-49: терминал (cancelled) хаашаа ч шилжихгүй; closed зөвхөн in_progress руу", () => {
    for (const to of ["new", "in_progress", "submitted", "returned", "closed"]) {
      expect(canTransitionTask("cancelled", to)).toBe(false);
    }
    expect(canTransitionTask("closed", "in_progress")).toBe(true);
    expect(canTransitionTask("closed", "submitted")).toBe(false);
  });

  it("Q-44: өгөгч хаасан даалгаврыг дахин нээнэ; авагч эсвэл бусад төлөвөөс үгүй", () => {
    expect(checkReopenTask(ASSIGNER, t("closed"))).toBeNull();
    expect(checkReopenTask(ASSIGNEE, t("closed"))).toBe("Зөвхөн өгөгч дахин нээж болно.");
    for (const s of ["new", "in_progress", "submitted", "returned", "cancelled"]) {
      expect(checkReopenTask(ASSIGNER, t(s))).toBe("Зөвхөн хаагдсан даалгаврыг дахин нээж болно.");
    }
  });

  it("Q-49: биелэлтийг new/in_progress/returned-оос л илгээнэ, зөвхөн авагч", () => {
    for (const s of ["new", "in_progress", "returned"]) expect(checkSubmitTask(ASSIGNEE, t(s))).toBeNull();
    for (const s of ["submitted", "closed", "cancelled"]) {
      expect(checkSubmitTask(ASSIGNEE, t(s))).toBe("Одоогийн статусаас биелэлт илгээх боломжгүй.");
    }
    expect(checkSubmitTask(ASSIGNER, t("new"))).toBe("Зөвхөн авагч биелэлт илгээж болно.");
  });

  it("Q-49: буцаах/хаах нь зөвхөн submitted үед, зөвхөн өгөгч", () => {
    expect(checkReturnTask(ASSIGNER, t("submitted"))).toBeNull();
    expect(checkCloseTask(ASSIGNER, t("submitted"))).toBeNull();
    for (const s of ["new", "in_progress", "returned", "closed", "cancelled"]) {
      expect(checkReturnTask(ASSIGNER, t(s))).toBe("Зөвхөн илгээсэн даалгаврыг буцааж болно.");
      expect(checkCloseTask(ASSIGNER, t(s))).toBe("Зөвхөн илгээсэн даалгаврыг хааж болно.");
    }
    expect(checkReturnTask(ASSIGNEE, t("submitted"))).toBe("Зөвхөн өгөгч (эсвэл түүний орлогч) буцааж болно.");
    expect(checkCloseTask(ASSIGNEE, t("submitted"))).toBe("Зөвхөн өгөгч (эсвэл түүний орлогч) хааж болно.");
  });

  it("Q-49: цуцлах нь new/in_progress/returned үед, зөвхөн өгөгч; терминал төлөв буцахгүй", () => {
    expect(checkCancelTask(ASSIGNER, t("new"))).toBeNull();
    expect(checkCancelTask(ASSIGNER, t("in_progress"))).toBeNull();
    for (const s of ["submitted", "closed", "cancelled"]) {
      expect(checkCancelTask(ASSIGNER, t(s))).not.toBeNull();
    }
    expect(checkCancelTask(ASSIGNEE, t("new"))).toBe("Зөвхөн өгөгч цуцалж болно.");
  });

  it("TASK-008 · Q-44: буцаасан (returned) даалгаврыг өгөгч цуцалж болно", () => {
    expect(checkCancelTask(ASSIGNER, t("returned"))).toBeNull();
  });

  it("Q-44: сунгалтын хүсэлтийг зөвхөн авагч, идэвхтэй төлвөөс гаргана", () => {
    for (const s of ["new", "in_progress", "returned"]) expect(checkRequestExtension(ASSIGNEE, t(s))).toBeNull();
    expect(checkRequestExtension(ASSIGNEE, t("submitted"))).toBe("Одоогийн статусаас хүсэлт гаргах боломжгүй.");
    expect(checkRequestExtension(ASSIGNER, t("new"))).toBe("Зөвхөн авагч хугацаа сунгах хүсэлт гаргаж болно.");
  });
});

describe("сунгалтын хүсэлт шийдвэрлэх", () => {
  it("зөвхөн pending хүсэлтийг шийдвэрлэнэ", () => {
    expect(checkExtensionPending("pending")).toBeNull();
    expect(checkExtensionPending("approved")).toBe("Хүсэлт аль хэдийн шийдвэрлэгдсэн байна.");
    expect(checkExtensionPending("rejected")).toBe("Хүсэлт аль хэдийн шийдвэрлэгдсэн байна.");
  });
  it("зөвхөн даалгаврыг өгөгч шийдвэрлэнэ", () => {
    const task = { assignedBy: ASSIGNER, assignedTo: ASSIGNEE };
    expect(checkExtensionReviewer(ASSIGNER, task)).toBeNull();
    expect(checkExtensionReviewer(ASSIGNEE, task)).toBe("Зөвхөн өгөгч (эсвэл түүний орлогч) хүсэлтийг шийдвэрлэж болно.");
  });
  it("зөвшөөрөхөд шинэ хугацаа өнгөрсөн бол алдаа (яг цагаар)", () => {
    const now = new Date("2026-11-11T02:00:00Z");
    expect(checkApprovedExtensionDate(new Date("2026-11-11T02:00:01Z"), now)).toBeNull();
    expect(checkApprovedExtensionDate(new Date("2026-11-11T02:00:00Z"), now)).toMatch(/өнгөрсөн/);
    expect(checkApprovedExtensionDate(new Date("2026-11-10T00:00:00Z"), now)).toMatch(/Татгалзана уу/);
  });
});

describe("даалгаврын эрх / хүрээ", () => {
  it("тал (өгөгч, авагч) даалгаврыг харна, бусад биш", () => {
    expect(isTaskParty(ASSIGNER, t("new"))).toBe(true);
    expect(isTaskParty(ASSIGNEE, t("new"))).toBe(true);
    expect(isTaskParty("other", t("new"))).toBe(false);
  });

  it("TASK-005: tasks:assign эрхтэй (эсвэл *) хүн талууд биш ч дэлгэрэнгүйг харна (одоогийн ажиллагаа)", () => {
    expect(hasTaskOverviewPermission(["tasks:assign"])).toBe(true);
    expect(hasTaskOverviewPermission(["*"])).toBe(true);
    expect(hasTaskOverviewPermission(["tasks:list"])).toBe(false);
  });

  it("Q-21: tasks:assign ганцаараа байгууллагын хэмжээний эрх биш", () => {
    expect(hasOrgWideAssignPermission(["tasks:assign"])).toBe(false);
  });

  it("Q-21 · tasks:assign:org нь байгууллагын хэмжээний эрх; organizations:update нууц тэмдэг биш", () => {
    expect(hasOrgWideAssignPermission(["tasks:assign:org"])).toBe(true);
    expect(hasOrgWideAssignPermission(["organizations:update"])).toBe(false);
  });

  it("Q-31: нэгжийн хүрээнээс гадуурх авагчийг илрүүлнэ (хүрээнд = аль нэг гишүүнчлэлтэй хүн)", () => {
    const list = [{ id: "a" }, { id: "b" }];
    expect(findOutOfScopeAssignees(list, ["a"])).toEqual([{ id: "b" }]);
    expect(findOutOfScopeAssignees(list, ["a", "b"])).toEqual([]);
  });

  it("TASK-004 · нэгжгүй авагч нэгжийн хүрээний шалгалтыг тойрч болохгүй", () => {
    expect(findOutOfScopeAssignees([{ id: "a" }], [])).toHaveLength(1);
  });
});

describe("Q-51: 'хугацаа дөхж байна' мэдэгдлийн үлдсэн хугацаа", () => {
  const now = new Date("2026-11-11T00:00:00Z");
  const at = (ms: number) => new Date(now.getTime() + ms);
  it("цаг+минут, зөвхөн цаг, зөвхөн минут", () => {
    expect(formatDueSoonRemaining(at(90 * 60_000), now)).toBe("1 цаг 30 минут");
    expect(formatDueSoonRemaining(at(120 * 60_000), now)).toBe("2 цаг");
    expect(formatDueSoonRemaining(at(45 * 60_000), now)).toBe("45 минут");
  });
  it("дор хаяж 1 минут; секунд дээш тоймлоно", () => {
    expect(formatDueSoonRemaining(at(5_000), now)).toBe("1 минут");
    expect(formatDueSoonRemaining(at(61_000), now)).toBe("2 минут");
  });
});
