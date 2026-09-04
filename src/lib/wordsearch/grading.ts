// Тоглогчийн зурсан эхлэх/төгсгөх нүд аль нэг үгтэй тохирч байгаа эсэхийг тооцно —
// findWord action үүнийг дуудна.
//
// ЧУХАЛ (2026-09-04 засвар): анх зурсан ЗАМЫГ л биш, тэр замын дагуух ЖИНХЭНЭ ҮСГҮҮДИЙГ
// (gridLetters-ээс) уншиж, аль нэг зорилтот үгийн текст (аль ч чиглэлд — урагш/хойш)
// ТОХИРЧ БАЙГАА эсэхийг шалгана. Өмнө нь ЗӨВХӨН placement-ийн ЯГ (startRow,startCol,dr,dc,
// урт) координатыг шалгадаг байсан тул богино үг (жишээ: "УС") grid-ийн filler үсгүүд эсвэл
// өөр үгтэй санамсаргүй давхцаж ХОЁР ДАХИН гарвал зөвхөн "албан ёсны" байршилд нь л кредит
// өгч, ижил үсэгтэй боловч өөр байрлалд зурсан тохиолдолд "олдсонгүй" гэж буруу татгалздаг
// байсан (тоглогчид маш ойлгомжгүй санагддаг байсан баг). Эсрэг чиглэлд зурах (placement-ийн
// dr,dc-ийн эсрэг тал) ч мөн адил "олдсон" гэж тооцогдоно (жинхэнэ word search тоглоомуудын
// стандарт зан төлөв) — энэ нь өмнө нь тусад нь тэмдэглэгдсэн "reverse direction never
// matches" алдааг ЧАРНАА засна.

export interface WordSearchGradeWord {
  id: string;
  /** Normalized (том үсгээр) — gridLetters-ийн үсэгтэй ЯГ ижил кодчилолтой байх ёстой. */
  word: string;
}

function readPathLetters(
  gridLetters: string[][],
  startRow: number, startCol: number, dr: number, dc: number, steps: number,
): string | null {
  let s = "";
  for (let i = 0; i <= steps; i++) {
    const r = startRow + dr * i;
    const c = startCol + dc * i;
    const row = gridLetters[r];
    if (!row || row[c] === undefined) return null; // хүрээнээс гарсан (онолын хувьд боломжгүй ч хамгаалалт)
    s += row[c];
  }
  return s;
}

/**
 * Тоглогчийн сонгосон эхлэх (startRow,startCol) → төгсгөх (endRow,endCol) нүд шулуун шугам
 * мөн эсэхийг шалгаад, тэр замын дагуух үсгүүд (аль ч чиглэлд уншсан ч) `words`-ийн аль нэгтэй
 * тохирвол тэр үгийн id-г буцаана. Тохирохгүй бол null.
 */
export function computeSelectionMatch(
  startRow: number,
  startCol: number,
  endRow: number,
  endCol: number,
  gridLetters: string[][],
  words: WordSearchGradeWord[],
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

  const steps = Math.max(absRow, absCol);
  const forward = readPathLetters(gridLetters, startRow, startCol, dr, dc, steps);
  if (forward === null) return null;
  const reversed = [...forward].reverse().join("");

  // ЧУХАЛ: ХОЁР тусдаа pass (нэг холимог pass БИШ) — хэрэв puzzle-д хоорондоо ЭСРЭГ бичлэгтэй
  // ХОС үг байвал (жишээ: "КОТ" ба "ТОК" хоёул зорилтот үг) нэг холимог давталт `words`-ийн
  // DB-ээс ирсэн ЭРЭМБЭГҮЙ дарааллаас хамааран буруу үгийг олоод, зөв үгийг хэзээ ч олдохгүй
  // болгодог race байсан (2026-09-04, code review-оор олдсон). Forward уншилт ЯМАГТ эхэлж
  // БҮХ үгээр шалгагдана — ингэснээр АЛБАН ЁСНЫ чиглэлдээ зурсан үг array-ийн дарааллаас үл
  // хамааран ЯМАГТ зөв олддог баталгаатай болно. Зөвхөн forward тохирохгүй үед л reversed
  // шалгана (жишээ: албан ёсны placement-ийг ЭСРЭГ чиглэлд зурах, эсвэл filler-ийн санамсаргүй
  // reverse давхцал).
  for (const w of words) {
    if (w.word === forward) return w.id;
  }
  for (const w of words) {
    if (w.word === reversed) return w.id;
  }
  return null;
}
