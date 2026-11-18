/** 360° нууцлалын босго + мөчлөгийн шилжилтийн цэвэр шалгалт
 *  (server/actions/review-report.ts, review-cycles.ts, review-take.ts-аас гаргасан, ажиллагаа хэвээр). */

export type Rel = "self" | "manager" | "peer" | "report";

/** Q-15 / R360-003: an anonymous group (peer / report) needs at least 3 answers — for scores and text. */
export const REVIEW_ANON_MIN = 3;

/** The cycle's own threshold, but never below 3 (older cycles were created with 2). */
export function effectiveMinResponses(cycleMin: number): number {
  return Math.max(cycleMin, REVIEW_ANON_MIN);
}

/** peer/report л босготой; self/manager нээлттэй (нэртэй — Q-15). */
export function isGroupHidden(rel: Rel, submittedCount: number, minResponses: number): boolean {
  return (rel === "peer" || rel === "report") && submittedCount < minResponses;
}

/**
 * R360-003: an anonymous group's open text is shown only when THAT group reached the threshold;
 * the (named) manager does not count toward it. True when at least one anonymous group qualifies.
 */
export function isTextGateMet(sub: { manager: number; peer: number; report: number }, minResponses: number): boolean {
  return sub.peer >= minResponses || sub.report >= minResponses;
}

/** R360-006: a competency score of an anonymous group is shown only with enough answers for THAT competency. */
export function isCompetencyGroupHidden(rel: Rel, groupHidden: boolean, answerCount: number, minResponses: number): boolean {
  return (rel === "peer" || rel === "report") && (groupHidden || answerCount < minResponses);
}

export type Check = { ok: true } | { ok: false; error: string };

export function checkStartCycle(status: string, subjectCount: number, subjectsWithoutManager: string[] = []): Check {
  if (status !== "draft") return { ok: false, error: "Зөвхөн ноорог мөчлөгийг эхлүүлэх боломжтой." };
  if ((subjectCount ?? 0) === 0) return { ok: false, error: "Үнэлэгдэх ажилтангүй мөчлөг эхлүүлэх боломжгүй." };
  // Q-16 / R360-004: every subject needs at least one manager reviewer
  if (subjectsWithoutManager.length > 0) {
    return { ok: false, error: `Удирдлага томилоогүй ажилтан байна: ${subjectsWithoutManager.join(", ")}.` };
  }
  return { ok: true };
}

/** Q-16: peers below the threshold do not block the start, but their group result will stay hidden. */
export function peerShortageWarning(subjectsShortOfPeers: string[], minResponses: number): string | undefined {
  if (subjectsShortOfPeers.length === 0) return undefined;
  return `Хамт олон ${minResponses}-аас цөөн томилогдсон тул дараах ажилтнуудын хамт олны үр дүн нууцлалын улмаас харагдахгүй: ${subjectsShortOfPeers.join(", ")}.`;
}

/** R360-006: competencies are frozen while a cycle is active (adding / deactivating would skew thresholds). */
export function checkCompetencyEditable(activeCycleCount: number): Check {
  if (activeCycleCount > 0) {
    return { ok: false, error: "Идэвхтэй 360° мөчлөг явагдаж байх үед ур чадварыг нэмэх, идэвхгүй болгох боломжгүй." };
  }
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
