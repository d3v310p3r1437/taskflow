import { describe, it, expect } from "vitest";
import { formatActorLabel, shouldSkipSelfNotify } from "./actor-label";

describe("notify", () => {
  it("Q-60: өөртөө мэдэгдэл явуулахгүй", () => {
    expect(shouldSkipSelfNotify("u1", "u1")).toBe(true);
    expect(shouldSkipSelfNotify("u1", "u2")).toBe(false);
  });
  it("Q-60: actor шошго 'Х.Нэр'", () => {
    expect(formatActorLabel({ lastName: "Бат", firstName: "Дорж" })).toBe("Б.Дорж");
  });
  it("Q-60: actor олдохгүй бол 'Хэрэглэгч'", () => {
    expect(formatActorLabel(undefined)).toBe("Хэрэглэгч");
    expect(formatActorLabel({ lastName: "Бат", firstName: null })).toBe("Хэрэглэгч");
  });
});
