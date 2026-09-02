import { describe, it, expect } from "vitest";
import { computeSelectionMatch, type WordSearchGradePlacement } from "./grading";

const placements: WordSearchGradePlacement[] = [
  // "КОТ" зүүнээс баруун (dr=0, dc=1), (2,2)-с эхэлнэ
  { id: "p1", startRow: 2, startCol: 2, dr: 0, dc: 1, word: "КОТ" },
  // "НОХОЙ" дээрээс доош (dr=1, dc=0), (0,5)-с эхэлнэ
  { id: "p2", startRow: 0, startCol: 5, dr: 1, dc: 0, word: "НОХОЙ" },
];

describe("computeSelectionMatch", () => {
  it("зөв зурсан үг (яг эхлэх цэг + чиглэл + урт таарсан) олдоно", () => {
    expect(computeSelectionMatch(2, 2, 2, 4, placements)).toBe("p1");
    expect(computeSelectionMatch(0, 5, 4, 5, placements)).toBe("p2");
  });

  it("буруу зам (шулуун шугам биш — 'L' хэлбэр) олдохгүй", () => {
    expect(computeSelectionMatch(2, 2, 3, 4, placements)).toBeNull();
  });

  it("эсрэг чиглэлд зурвал (placement-ийн (dr,dc)-тэй таарахгүй) олдохгүй", () => {
    // "КОТ" яг таарах эсрэг чиглэл: (2,4)→(2,2) буюу dr=0,dc=-1 — placement нь dc=1 тул тохирохгүй
    expect(computeSelectionMatch(2, 4, 2, 2, placements)).toBeNull();
  });

  it("дэд мөр (хэсэгчилсэн урттай зам) олдохгүй", () => {
    // "КОТ" эхлэх цэгээс зөв чиглэлд, гэхдээ дутуу урттай (2 нүд, бодит үг 3 нүдтэй)
    expect(computeSelectionMatch(2, 2, 2, 3, placements)).toBeNull();
  });

  it("нэг нүд сонгосон (эхлэх=төгсгөх) хүчингүй", () => {
    expect(computeSelectionMatch(2, 2, 2, 2, placements)).toBeNull();
  });
});
