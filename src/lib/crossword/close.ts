// closeCrossword (auto-finish sweep, Q-17 / CW-002): бүх in_progress оролдлогыг дуусгана.
// Хадгалсан хариулт (draft_answers) байхгүй эсвэл хоосон бол хоосон map → 0 оноо.

export function draftAnswerMap(draftAnswers: Record<string, string> | null): Map<string, string> {
  return new Map(Object.entries(draftAnswers ?? {}));
}
