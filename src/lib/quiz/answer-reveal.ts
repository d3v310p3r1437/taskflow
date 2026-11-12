/**
 * QUIZ-002: correct answers (resultVisibility="answers") are shown only once they can no longer be
 * used to pass a later attempt — the user has passed, has no attempts left, or the quiz window has closed.
 * Compliance quizzes have unlimited attempts, so for them only "passed" or "window closed" count.
 */
export type AnswerRevealInput = {
  resultVisibility: string;
  mode:             string;
  status:           string;   // quiz status (published / closed / archived …)
  maxAttempts:      number;
  availableTo:      Date;
  completedCount:   number;   // the user's submitted + expired attempts
  hasPassed:        boolean;  // any of the user's attempts passed
  now:              Date;
};

export function mayRevealAnswers(i: AnswerRevealInput): boolean {
  if (i.resultVisibility !== "answers") return false;
  if (i.hasPassed) return true;
  if (i.status !== "published" || i.now > i.availableTo) return true;
  if (i.mode === "compliance") return false;
  return i.completedCount >= i.maxAttempts;
}
