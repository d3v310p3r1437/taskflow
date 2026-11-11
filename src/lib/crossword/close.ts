// closeCrossword (auto-finish sweep): ямар in_progress оролдлогыг дуусгахыг шийднэ.
// draft_answers огт хадгалагдаагүй ЭСВЭЛ бүх нүд хоосон бол дуусгахгүй (in_progress хэвээр).

export function isFinalizableDraft(draftAnswers: Record<string, string> | null): boolean {
  return draftAnswers !== null && Object.values(draftAnswers).some((v) => v.trim().length > 0);
}
