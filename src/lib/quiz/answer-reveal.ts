/**
 * QUIZ-002 / D-22: correct answers (resultVisibility="answers") are shown only once they can no longer
 * help a later attempt — no attempts left, or the quiz window/status has closed. Passing alone is not
 * enough (a passed user may still retake and score 100%, or pass the answers on).
 * Compliance quizzes have unlimited attempts, so for them only "window closed" counts.
 * Practice mode is unaffected (answers shown per question there).
 */
export type AnswerRevealInput = {
  resultVisibility: string;
  mode:             string;
  status:           string;   // quiz status (published / closed / archived …)
  maxAttempts:      number;
  availableTo:      Date;
  completedCount:   number;   // the user's submitted + expired attempts
  now:              Date;
};

export function mayRevealAnswers(i: AnswerRevealInput): boolean {
  if (i.resultVisibility !== "answers") return false;
  if (i.status !== "published" || i.now > i.availableTo) return true;
  if (i.mode === "compliance") return false;
  return i.completedCount >= i.maxAttempts;
}
