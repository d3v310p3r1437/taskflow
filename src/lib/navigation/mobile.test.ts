import { describe, expect, it } from "vitest";
import { MODULE_KEYS, type ModuleKey } from "@/lib/modules/registry";
import { isImmersivePath, matchesNavSearch, mobileBackHref, mobileTabs, quickActions } from "./mobile";

const ALL = new Set<ModuleKey>(MODULE_KEYS);
const without = (...off: ModuleKey[]) => new Set(MODULE_KEYS.filter((k) => !off.includes(k)));
const hrefs = (items: { href: string }[]) => items.map((i) => i.href);

describe("phone navigation", () => {
  it("bar: tasks and chat; a switched-off module gives its place to the next one", () => {
    expect(hrefs(mobileTabs([], ALL))).toEqual(["/tasks", "/chat"]);
    expect(hrefs(mobileTabs([], without("chat")))).toEqual(["/tasks", "/attendance"]);
    expect(hrefs(mobileTabs(["*"], without("chat", "tasks", "attendance")))).toEqual(["/announcements", "/leave"]);
    expect(mobileTabs(["*"], new Set())).toEqual([]);
  });

  it("quick actions follow the module and the permission", () => {
    expect(hrefs(quickActions([], ALL))).not.toContain("/tasks/new");
    expect(hrefs(quickActions(["tasks:assign"], ALL))).toContain("/tasks/new");
    expect(hrefs(quickActions(["*"], without("safety", "leave")))).toEqual(["/attendance/scan", "/trips/new", "/requests/new", "/attendance/corrections", "/letters", "/tasks/new"]);
  });

  it("back goes to the parent page; menu pages have none", () => {
    expect(mobileBackHref("/safety")).toBeNull();
    expect(mobileBackHref("/evaluations/360/my")).toBeNull();
    expect(mobileBackHref("/safety/7b0f3c0e-0000-4000-8000-000000000001")).toBe("/safety");
    expect(mobileBackHref("/trips/new")).toBe("/trips");
    expect(mobileBackHref("/petitions/7b0f3c0e-0000-4000-8000-000000000001/edit")).toBe("/petitions/7b0f3c0e-0000-4000-8000-000000000001");
    expect(mobileBackHref("/somewhere-unknown")).toBe("/dashboard");
  });

  it("the bar is hidden only while a test or game runs", () => {
    for (const p of ["/quiz/x/take", "/quiz/practice/x/take", "/quiz/live/x", "/crossword/x/play", "/wordsearch/x/play"]) expect(isImmersivePath(p), p).toBe(true);
    for (const p of ["/quiz", "/quiz/x", "/quiz/manage/live/new", "/crossword/manage", "/tasks/x"]) expect(isImmersivePath(p), p).toBe(false);
  });

  it("menu search: every word, any case", () => {
    expect(matchesNavSearch("Миний хуваарь", "ХУВ мин")).toBe(true);
    expect(matchesNavSearch("Миний хуваарь", "чат")).toBe(false);
    expect(matchesNavSearch("Чат", "  ")).toBe(true);
  });
});
