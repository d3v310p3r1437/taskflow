import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import {
  checkStartTask, checkSubmitTask, checkReturnTask, checkCloseTask, checkCancelTask,
  checkRequestExtension, checkExtensionPending, checkExtensionReviewer, checkApprovedExtensionDate,
  hasOrgWideAssignPermission, isTaskParty, hasTaskOverviewPermission, findOutOfScopeAssignees,
  formatDueSoonRemaining,
} from "./rules";

const ASSIGNER = "boss";
const ASSIGNEE = "emp";
const t = (status: string) => ({ assignedBy: ASSIGNER, assignedTo: ASSIGNEE, status });

describe("Q-44/Q-49: даалгаврын төлөв шилжилт", () => {
  it("Q-44: авагч зөвхөн new-ийг эхлүүлнэ", () => {
    expect(checkStartTask(ASSIGNEE, t("new"))).toBeNull();
    expect(checkStartTask(ASSIGNEE, t("in_progress"))).toBe("Зөвхөн шинэ статустай даалгаврыг эхлүүлж болно.");
    expect(checkStartTask(ASSIGNER, t("new"))).toBe("Зөвхөн авагч эхлүүлж болно.");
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
    expect(checkReturnTask(ASSIGNEE, t("submitted"))).toBe("Зөвхөн өгөгч буцааж болно.");
    expect(checkCloseTask(ASSIGNEE, t("submitted"))).toBe("Зөвхөн өгөгч хааж болно.");
  });

  it("Q-49: цуцлах нь new/in_progress үед, зөвхөн өгөгч; терминал төлөв буцахгүй", () => {
    expect(checkCancelTask(ASSIGNER, t("new"))).toBeNull();
    expect(checkCancelTask(ASSIGNER, t("in_progress"))).toBeNull();
    for (const s of ["submitted", "closed", "cancelled"]) {
      expect(checkCancelTask(ASSIGNER, t(s))).not.toBeNull();
    }
    expect(checkCancelTask(ASSIGNEE, t("new"))).toBe("Зөвхөн өгөгч цуцалж болно.");
  });

  knownBug("TASK-008", "Q-44: буцаасан (returned) даалгаврыг өгөгч цуцалж болно", () => {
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
    expect(checkExtensionReviewer(ASSIGNER, ASSIGNER)).toBeNull();
    expect(checkExtensionReviewer(ASSIGNEE, ASSIGNER)).toBe("Зөвхөн өгөгч хүсэлтийг шийдвэрлэж болно.");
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

  knownBug("Q-21", "tasks:assign:org нь байгууллагын хэмжээний эрх; organizations:update нууц тэмдэг биш", () => {
    expect(hasOrgWideAssignPermission(["tasks:assign:org"])).toBe(true);
    expect(hasOrgWideAssignPermission(["organizations:update"])).toBe(false);
  });

  it("Q-31: нэгжийн хүрээнээс гадуурх авагчийг илрүүлнэ", () => {
    const list = [{ id: "a", unitId: "u1" }, { id: "b", unitId: "u2" }];
    expect(findOutOfScopeAssignees(list, ["u1"])).toEqual([{ id: "b", unitId: "u2" }]);
    expect(findOutOfScopeAssignees(list, ["u1", "u2"])).toEqual([]);
  });

  knownBug("TASK-004", "үндсэн нэгжгүй авагч нэгжийн хүрээний шалгалтыг тойрч болохгүй", () => {
    const list = [{ id: "a", unitId: null as string | null }];
    expect(findOutOfScopeAssignees(list, ["u1"])).toHaveLength(1);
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
