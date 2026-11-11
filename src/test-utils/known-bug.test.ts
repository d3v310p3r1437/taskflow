import { describe, expect } from "vitest";
import { knownBug } from "./known-bug";

describe("knownBug", () => {
  knownBug("SELF-TEST", "stays green while the assertion fails", () => {
    expect(1 + 1).toBe(3);
  });
});
