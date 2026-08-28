import { describe, it, expect } from "vitest";
import { parseCrosswordWorkbook } from "./import-parse";

const HEADER = ["Асуулт", "Хариулт"];

describe("parseCrosswordWorkbook — duplicate counting", () => {
  it("санд аль хэдийн байгаа хариултыг duplicateInBankCount-д тоолно", () => {
    const aoa = [
      HEADER,
      ["Асуулт 1", "тав"],
      ["Асуулт 2", "зургаа"],
    ];
    const result = parseCrosswordWorkbook(aoa, {
      existingNormalizedAnswers: new Set(["ТАВ"]),
    });
    expect(result.duplicateInBankCount).toBe(1);
    expect(result.duplicateInFileCount).toBe(0);
    expect(result.rows).toHaveLength(2);
  });

  it("файл дотроо давхацсан хариултыг duplicateInFileCount-д тоолно (сан хоосон байсан ч)", () => {
    const aoa = [
      HEADER,
      ["Асуулт 1", "тав"],
      ["Асуулт 2", "тав"],
      ["Асуулт 3", "зургаа"],
    ];
    const result = parseCrosswordWorkbook(aoa, {
      existingNormalizedAnswers: new Set(), // сан хоосон
    });
    expect(result.duplicateInBankCount).toBe(0);
    expect(result.duplicateInFileCount).toBe(1);
    expect(result.rows).toHaveLength(3);
  });

  it("сан дахь давхардал ба файл доторх давхардал хоёулаа зэрэг гарч болно", () => {
    const aoa = [
      HEADER,
      ["Асуулт 1", "тав"],  // duplicate vs bank
      ["Асуулт 2", "тав"],  // vs bank давхцал давамгайлна (доор баталгаажина)
      ["Асуулт 3", "зургаа"],
      ["Асуулт 4", "зургаа"], // duplicate vs earlier file row
    ];
    const result = parseCrosswordWorkbook(aoa, {
      existingNormalizedAnswers: new Set(["ТАВ"]),
    });
    expect(result.duplicateInBankCount).toBe(2); // мөр2, мөр3 хоёулаа "ТАВ" → санд байгаа тул аль аль нь bank-dup
    expect(result.duplicateInFileCount).toBe(1); // мөр5 "зургаа" → файл доторх давхардал
  });
});
