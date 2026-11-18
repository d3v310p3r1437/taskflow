import { describe, it, expect } from "vitest";
import { planAnswerDiff } from "./answer-diff";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const C = "00000000-0000-0000-0000-00000000000c";

describe("QUIZ-005 answer diff", () => {
  it("засахад хуучин id хадгалагдана, шинэ нь insert, хасагдсан нь remove", () => {
    const r = planAnswerDiff(
      [A, B, C],
      [{ id: B, text: "b2", isCorrect: true }, { text: "new", isCorrect: false }, { id: A, text: "a", isCorrect: false }],
      new Set(),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.update.map((u) => [u.id, u.sortOrder])).toEqual([[B, 0], [A, 2]]);
    expect(r.insert.map((i) => [i.text, i.sortOrder])).toEqual([["new", 1]]);
    expect(r.remove).toEqual([C]);
  });

  it("оролдлогод ашиглагдсан хариултыг устгахыг хориглоно", () => {
    const r = planAnswerDiff([A, B], [{ id: A, text: "a", isCorrect: true }, { text: "x", isCorrect: false }], new Set([B]));
    expect(r).toEqual({ ok: false, reason: "in_use", ids: [B] });
  });

  it("ашиглагдсан ч хэвээр үлдсэн хариултын зөв эсэхийг сольж болно", () => {
    const r = planAnswerDiff([A, B], [{ id: A, text: "a", isCorrect: false }, { id: B, text: "b", isCorrect: true }], new Set([A, B]));
    expect(r.ok).toBe(true);
  });

  it("өөр асуултын id эсвэл давхардсан id-г татгалзана", () => {
    expect(planAnswerDiff([A], [{ id: C, text: "c", isCorrect: true }], new Set())).toMatchObject({ ok: false, reason: "unknown_id" });
    expect(planAnswerDiff([A], [{ id: A, text: "a", isCorrect: true }, { id: A, text: "a", isCorrect: false }], new Set()))
      .toMatchObject({ ok: false, reason: "duplicate_id" });
  });
});
