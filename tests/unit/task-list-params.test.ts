import { describe, it, expect } from "vitest";
import {
  parseTaskListParams,
  likeContains,
  clampPage,
  tasksHref,
  MY_TASK_VIEWS,
  UNIT_TASK_VIEWS,
  TASK_PAGE_SIZE,
} from "@/lib/tasks/list-params";

describe("RM-17: parseTaskListParams", () => {
  it("defaults", () => {
    expect(parseTaskListParams({}, MY_TASK_VIEWS)).toEqual({
      view: "active", q: undefined, priority: undefined, overdue: false, page: 1, period: "all",
    });
  });

  it("parses valid state", () => {
    const p = parseTaskListParams(
      { view: "active", q: "  тайлан ", priority: "urgent", overdue: "1", page: "3" },
      MY_TASK_VIEWS,
    );
    expect(p).toMatchObject({ view: "active", q: "тайлан", priority: "urgent", overdue: true, page: 3 });
  });

  it("invalid values fall back instead of throwing", () => {
    const p = parseTaskListParams(
      { view: "stats", q: "x".repeat(500), priority: "bogus", overdue: "yes", page: "-2", period: "year" },
      MY_TASK_VIEWS,
    );
    expect(p).toMatchObject({ view: "active", q: undefined, priority: undefined, overdue: false, page: 1, period: "all" });
    expect(parseTaskListParams({ page: "abc" }, MY_TASK_VIEWS).page).toBe(1);
    expect(parseTaskListParams({ page: "2.5" }, MY_TASK_VIEWS).page).toBe(1);
  });

  it("overdue only applies to the active view", () => {
    expect(parseTaskListParams({ view: "closed", overdue: "1" }, MY_TASK_VIEWS).overdue).toBe(false);
  });

  it("view and period are per-list", () => {
    expect(parseTaskListParams({ view: "stats", period: "thisMonth" }, UNIT_TASK_VIEWS)).toMatchObject({
      view: "stats", period: "thisMonth",
    });
  });

  it("array params take the first value; blank search is no search", () => {
    expect(parseTaskListParams({ q: ["a", "b"], page: ["2", "9"] }, MY_TASK_VIEWS)).toMatchObject({ q: "a", page: 2 });
    expect(parseTaskListParams({ q: "   " }, MY_TASK_VIEWS).q).toBeUndefined();
  });
});

describe("RM-17: helpers", () => {
  it("likeContains escapes wildcards and backslash", () => {
    expect(likeContains("50%_a\\b")).toBe("%50\\%\\_a\\\\b%");
  });

  it("clampPage", () => {
    expect(clampPage(1, 0)).toEqual({ page: 1, totalPages: 1 });
    expect(clampPage(9, TASK_PAGE_SIZE + 1)).toEqual({ page: 2, totalPages: 2 });
    expect(clampPage(2, TASK_PAGE_SIZE)).toEqual({ page: 1, totalPages: 1 });
  });

  it("tasksHref drops defaults", () => {
    expect(tasksHref({ tab: "my", view: "active", defaultView: "active", page: 1 })).toBe("/tasks");
    expect(tasksHref({ tab: "unit", view: "stats", defaultView: "active", period: "all" })).toBe("/tasks?tab=unit&view=stats");
    expect(tasksHref({ tab: "assigned", view: "review", defaultView: "active", q: "a b", priority: "urgent", overdue: true, page: 3 }))
      .toBe("/tasks?tab=assigned&view=review&q=a+b&priority=urgent&overdue=1&page=3");
  });
});
