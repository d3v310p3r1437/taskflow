import { describe, expect, it } from "vitest";
import { findUngrantableKeys, isPlatformPermission } from "./catalog";

describe("permission catalog — AUTH-004 ceiling", () => {
  it("organization create/toggle are platform keys", () => {
    expect(isPlatformPermission("organizations:create")).toBe(true);
    expect(isPlatformPermission("organizations:toggle")).toBe(true);
    expect(isPlatformPermission("organizations:update")).toBe(false);
  });

  it("an editor may add keys they hold", () => {
    expect(findUngrantableKeys({ addedKeys: ["hr:read"], editorKeys: new Set(["hr:read", "roles:update"]) })).toEqual([]);
  });

  it("an editor may not add keys they lack", () => {
    expect(findUngrantableKeys({ addedKeys: ["audit:read"], editorKeys: new Set(["hr:read"]) })).toEqual(["audit:read"]);
  });

  it("self-scoped keys of the default HR / quiz-taker roles may be handed out (regression)", () => {
    expect(findUngrantableKeys({ addedKeys: ["hr:read", "hr:write", "employee:read-own"], editorKeys: new Set(["hr:read", "hr:write"]) })).toEqual([]);
    expect(findUngrantableKeys({ addedKeys: ["quiz:take"], editorKeys: new Set(["quiz:manage"]) })).toEqual([]);
  });

  it("platform keys are refused even when the editor holds them", () => {
    expect(findUngrantableKeys({ addedKeys: ["organizations:create"], editorKeys: new Set(["organizations:create"]) })).toEqual([
      "organizations:create",
    ]);
  });
});
