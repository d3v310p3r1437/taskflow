// QUIZ-005: асуулт засахад хариултын id-г хадгална (DELETE+INSERT биш). Хуучин оролдлогын
// selected_answer_id / correct_answer_id хэвээр хүчинтэй байх ёстой.

export interface IncomingAnswer {
  id?: string;
  text: string;
  imageUrl?: string;
  isCorrect: boolean;
}

export type AnswerDiff =
  | {
      ok: true;
      update: (IncomingAnswer & { id: string; sortOrder: number })[];
      insert: (IncomingAnswer & { sortOrder: number })[];
      remove: string[];
    }
  | { ok: false; reason: "unknown_id" | "duplicate_id" | "in_use"; ids: string[] };

/**
 * @param existingIds  тухайн асуултын одоогийн хариултын id-ууд
 * @param incoming     формоос ирсэн хариултууд (дарааллаар)
 * @param referencedIds оролдлого/live-д сонгогдсон эсвэл зөв хариултын snapshot болсон id-ууд
 */
export function planAnswerDiff(
  existingIds: string[],
  incoming: IncomingAnswer[],
  referencedIds: Set<string>,
): AnswerDiff {
  const existing = new Set(existingIds);
  const seen = new Set<string>();
  const dup: string[] = [];
  const unknown: string[] = [];
  for (const a of incoming) {
    if (!a.id) continue;
    if (seen.has(a.id)) dup.push(a.id);
    seen.add(a.id);
    if (!existing.has(a.id)) unknown.push(a.id);
  }
  if (dup.length) return { ok: false, reason: "duplicate_id", ids: dup };
  if (unknown.length) return { ok: false, reason: "unknown_id", ids: unknown };

  const remove = existingIds.filter((id) => !seen.has(id));
  const blocked = remove.filter((id) => referencedIds.has(id));
  if (blocked.length) return { ok: false, reason: "in_use", ids: blocked };

  const update: (IncomingAnswer & { id: string; sortOrder: number })[] = [];
  const insert: (IncomingAnswer & { sortOrder: number })[] = [];
  incoming.forEach((a, sortOrder) => {
    if (a.id) update.push({ ...a, id: a.id, sortOrder });
    else insert.push({ ...a, sortOrder });
  });
  return { ok: true, update, insert, remove };
}
