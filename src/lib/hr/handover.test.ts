import { describe, expect, it } from "vitest";
import { handoverSummary } from "./handover";

describe("Q-35 · хүлээлцэх жагсаалт", () => {
  it("lists only non-zero open items", () => {
    expect(handoverSummary({ tasksAssigned: 2, tasksGiven: 0, meetingTargets: 1, requests: 0, okr: 3 }))
      .toBe("2 хүлээн авсан даалгавар, 1 хурлын үүрэг, 3 хувийн OKR зорилго");
  });
  it("null when nothing is open", () => {
    expect(handoverSummary({ tasksAssigned: 0, tasksGiven: 0, meetingTargets: 0, requests: 0, okr: 0 })).toBeNull();
  });
});
