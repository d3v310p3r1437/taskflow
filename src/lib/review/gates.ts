/** 360° нууцлалын босго + мөчлөгийн шилжилтийн цэвэр шалгалт
 *  (server/actions/review-report.ts, review-cycles.ts, review-take.ts-аас гаргасан, ажиллагаа хэвээр). */

export type Rel = "self" | "manager" | "peer" | "report";

/** peer/report л босготой; self/manager нээлттэй. */
export function isGroupHidden(rel: Rel, submittedCount: number, minResponses: number): boolean {
  return (rel === "peer" || rel === "report") && submittedCount < minResponses;
}

/** Нээлттэй текст/нэгтгэсэн дунджийн хаалга: self-ээс бусад submitted ≥ minResponses (manager тоологдоно). */
export function isTextGateMet(sub: { manager: number; peer: number; report: number }, minResponses: number): boolean {
  return sub.manager + sub.peer + sub.report >= minResponses;
}

export type Check = { ok: true } | { ok: false; error: string };

export function checkStartCycle(status: string, subjectCount: number): Check {
  if (status !== "draft") return { ok: false, error: "Зөвхөн ноорог мөчлөгийг эхлүүлэх боломжтой." };
  if ((subjectCount ?? 0) === 0) return { ok: false, error: "Үнэлэгдэх ажилтангүй мөчлөг эхлүүлэх боломжгүй." };
  return { ok: true };
}

/** R360-001 / Q-16: results open only after the cycle closes — while reviews can still be
 *  submitted, watching the average change would reveal a single reviewer's score. */
export const REVIEW_RESULT_LOCKED_MSG = "Үр дүн мөчлөг хаагдсаны дараа харагдана.";
export function checkResultVisible(cycleStatus: string): Check {
  if (cycleStatus !== "closed") return { ok: false, error: REVIEW_RESULT_LOCKED_MSG };
  return { ok: true };
}

export function checkCloseCycle(status: string): Check {
  if (status !== "active") return { ok: false, error: "Зөвхөн идэвхтэй мөчлөгийг хаах боломжтой." };
  return { ok: true };
}

/** submitReview: идэвхтэй ур чадвар бүрт 1..5 оноо шаардана. */
export function checkAnswersComplete(
  activeIds: Set<string>,
  scoreByComp: Map<string, number>,
  scoreMin: number,
  scoreMax: number,
): Check {
  for (const id of activeIds) {
    const v = scoreByComp.get(id);
    if (v == null || v < scoreMin || v > scoreMax) {
      return { ok: false, error: "Бүх ур чадварт оноо (1–5) өгнө үү." };
    }
  }
  return { ok: true };
}
