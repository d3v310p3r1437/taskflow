import { describe, it, expect } from "vitest";
import { QUIZ_BOARD_KINDS, PLAN_LIVE_KINDS, REFOCUS_MIN_HIDDEN_MS, isNotificationKind, shouldRefreshOnReturn } from "./live";

describe("live refresh rules", () => {
  it("quiz board reacts to every kind its items notify with", () => {
    for (const k of ["quiz", "quiz_live", "crossword", "wordsearch"]) expect(QUIZ_BOARD_KINDS.has(k)).toBe(true);
    expect(QUIZ_BOARD_KINDS.has("task")).toBe(false);
  });
  it("live data signals never wake the bell; plan pages react to them and to plan notifications", () => {
    expect(isNotificationKind("live:plan")).toBe(false);
    expect(isNotificationKind("plan")).toBe(true);
    expect(PLAN_LIVE_KINDS.has("live:plan") && PLAN_LIVE_KINDS.has("plan")).toBe(true);
  });
  it("refreshes on return only after being hidden long enough", () => {
    expect(shouldRefreshOnReturn(null, 1_000_000)).toBe(false);
    expect(shouldRefreshOnReturn(1_000_000, 1_000_000 + REFOCUS_MIN_HIDDEN_MS - 1)).toBe(false);
    expect(shouldRefreshOnReturn(1_000_000, 1_000_000 + REFOCUS_MIN_HIDDEN_MS)).toBe(true);
  });
});
