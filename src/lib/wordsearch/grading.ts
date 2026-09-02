// Тоглогчийн зурсан эхлэх/төгсгөх нүд аль нэг placement-тэй тохирч байгаа эсэхийг тооцно —
// findWord action үүнийг дуудна. Crossword-ийн grading.ts-ээс ЯЛГААТАЙ: энд "хагас зөв"
// гэдэг ойлголт байхгүй — зам ЯГ placement-ийн (startRow,startCol,dr,dc,урт)-той бүрэн
// тохирвол л "олдсон", эс бол огт олдохгүй (хэсэгчилсэн/эсрэг чиглэлд кредит өгөхгүй).

export interface WordSearchGradePlacement {
  id: string;
  startRow: number;
  startCol: number;
  dr: number;
  dc: number;
  word: string;
}

/**
 * Тоглогчийн сонгосон эхлэх (startRow,startCol) → төгсгөх (endRow,endCol) нүд шулуун шугам
 * мөн эсэхийг шалгаад, тэр яг ижил (эхлэх цэг + чиглэл + урт) placement-ийг олно.
 * Эсрэг чиглэлд (жишээ: placement нь зүүнээс баруун тийш байрлаж байхад тоглогч баруунаас
 * зүүн тийш зурвал) ХЭЗЭЭ Ч тохирохгүй — placement бүр яг НЭГ (dr,dc)-тэй байдаг тул.
 */
export function computeSelectionMatch(
  startRow: number,
  startCol: number,
  endRow: number,
  endCol: number,
  placements: WordSearchGradePlacement[],
): string | null {
  const rowDiff = endRow - startRow;
  const colDiff = endCol - startCol;
  const dr = Math.sign(rowDiff);
  const dc = Math.sign(colDiff);

  if (dr === 0 && dc === 0) return null; // нэг нүд сонгосон — хүчингүй сонголт

  const absRow = Math.abs(rowDiff);
  const absCol = Math.abs(colDiff);
  // Шулуун шугам мөн эсэх: мөрөөр/баганаар (нэг тэнхлэг 0) эсвэл ЯГ диагональ (хоёр
  // тэнхлэгийн абсолют утга тэнцүү) байх ёстой — эс бол "L" хэлбэрийн зам, тохирохгүй.
  if (dr !== 0 && dc !== 0 && absRow !== absCol) return null;

  const length = Math.max(absRow, absCol) + 1;

  for (const p of placements) {
    if (p.startRow === startRow && p.startCol === startCol && p.dr === dr && p.dc === dc && p.word.length === length) {
      return p.id;
    }
  }
  return null;
}
