// Тоглогчийн бичсэн үг placement-ийн зөв үгтэй тохирч байгаа эсэхийг тооцно —
// submitCrosswordAnswers болон closeCrossword (auto-finish sweep) хоёулаа ашиглана.
// Бүтэн зөв эсвэл 0 — хэсэгчилсэн зөвд кредит өгөхгүй.

import { normalizeAnswer } from "./normalize";

export const MAX_SUBMITTED_WORD_LENGTH = 255; // crosswordAnswers.submittedWord баганын хязгаар

export interface GradePlacement {
  id: string;
  word: string;
}

export interface GradedAnswer {
  placementId: string;
  submittedWord: string;
  isCorrect: boolean;
}

export interface GradeResult {
  correctLettersCount: number;
  totalLettersCount: number;
  answers: GradedAnswer[];
}

export function gradeCrosswordAnswers(
  placements: GradePlacement[],
  valueByPlacement: Map<string, string>,
): GradeResult {
  let correctLettersCount = 0;
  let totalLettersCount = 0;
  const answers: GradedAnswer[] = [];

  for (const p of placements) {
    totalLettersCount += p.word.length;
    const normalized = normalizeAnswer(valueByPlacement.get(p.id) ?? "");
    const isCorrect = normalized.length === p.word.length && normalized === p.word;
    if (isCorrect) correctLettersCount += p.word.length;
    answers.push({
      placementId: p.id,
      submittedWord: normalized.slice(0, MAX_SUBMITTED_WORD_LENGTH),
      isCorrect,
    });
  }

  return { correctLettersCount, totalLettersCount, answers };
}
