/** Гүйцэтгэлийн үнэлгээний төлөв шилжилт + dashboard хуваалт — цэвэр функцүүд
 *  (server/actions/performance-evaluations.ts, EvalPerformerTable-аас гаргасан, ажиллагаа хэвээр). */

export type SelfEvalCheck = { ok: true; newStatus: string } | { ok: false; error: string };

export function checkSelfEvaluation(input: { status: string; employeeUserId: string; sessionUserId: string }): SelfEvalCheck {
  if (input.employeeUserId !== input.sessionUserId) {
    return { ok: false, error: "Зөвхөн тухайн ажилтан өөрийгөө үнэлж болно." };
  }
  if (input.status === "completed") {
    return { ok: false, error: "Үнэлгээ дууссан тул өөрийн үнэлгээг засах боломжгүй." };
  }
  if (input.status === "cancelled") {
    return { ok: false, error: "Үнэлгээ цуцлагдсан байна." };
  }
  return { ok: true, newStatus: input.status === "initiated" ? "self_evaluated" : input.status };
}

export type FinalizeCheck = { ok: true } | { ok: false; error: string };
/**
 * Q-07 / EVAL-002 / EVAL-005: эцэслэх нь зөвхөн self_evaluated төлөвөөс (ажилтан өөрийгөө үнэлсний дараа).
 * Дууссан үнэлгээ түгжигдсэн — өөрчлөхийн тулд эхлээд reopenEvaluation.
 */
export function checkFinalize(input: { status: string; employeeUserId: string; sessionUserId: string }): FinalizeCheck {
  if (input.employeeUserId === input.sessionUserId) {
    return { ok: false, error: "Өөрийн үнэлгээг эцэслэх боломжгүй." };
  }
  if (input.status === "completed") {
    return { ok: false, error: "Үнэлгээ дууссан тул түгжигдсэн. Өөрчлөх бол эхлээд дахин нээнэ үү." };
  }
  if (input.status !== "self_evaluated") {
    return { ok: false, error: "Ажилтан өөрийгөө үнэлсний дараа эцэслэнэ." };
  }
  return { ok: true };
}

/** Q-07 / EVAL-002: дахин нээх — зөвхөн дууссан үнэлгээ; эрх нь байгууллагын evaluation:manage (тусад нь). */
export function checkReopen(
  status: string,
  hasSelfScore = true,
): { ok: true; newStatus: "self_evaluated" | "initiated" } | { ok: false; error: string } {
  if (status !== "completed") return { ok: false, error: "Зөвхөн дууссан үнэлгээг дахин нээнэ." };
  // a legacy evaluation finalized without a self-evaluation goes back to waiting for it (Q-07)
  return { ok: true, newStatus: hasSelfScore ? "self_evaluated" : "initiated" };
}

/**
 * Цуцлах (4.6 follow-up): дуусаагүй үнэлгээг (initiated / self_evaluated) шалтгаантай цуцална —
 * ажилтан гарсан, урт чөлөө авсан г.м. үед үүрд гацахгүй. Дууссаныг цуцлахгүй (эхлээд reopen).
 */
export function checkCancel(status: string): { ok: true } | { ok: false; error: string } {
  if (status === "cancelled") return { ok: false, error: "Үнэлгээ аль хэдийн цуцлагдсан." };
  if (status === "completed") return { ok: false, error: "Дууссан үнэлгээг цуцлах боломжгүй." };
  return { ok: true };
}

/** Байгууллагын хэмжээний evaluation:manage (эсвэл *) — :unit хангалтгүй. */
export function hasOrgEvaluationManage(perms: string[]): boolean {
  return perms.includes("*") || perms.includes("evaluation:manage");
}

export const SCORE_BUCKETS = [
  { label: "0–59", min: 0, max: 59 },
  { label: "60–69", min: 60, max: 69 },
  { label: "70–79", min: 70, max: 79 },
  { label: "80–89", min: 80, max: 89 },
  { label: "90–100", min: 90, max: 100 },
] as const;

export function bucketScores(scores: (number | null)[]): { label: string; min: number; max: number; count: number }[] {
  const buckets = SCORE_BUCKETS.map((b) => ({ label: b.label, min: b.min, max: b.max, count: 0 }));
  for (const score of scores) {
    if (score == null) continue;
    const b = buckets.find((b) => score >= b.min && score <= b.max);
    if (b) b.count++;
  }
  return buckets;
}

/** Q-06 / EVAL-004: оноон босго — Шилдэг ≥90, Анхаарал шаардсан <60 (эрэмбийн хэсэг биш). */
export const TOP_PERFORMER_MIN = 90;
export const ATTENTION_BELOW = 60;

export function splitPerformers<T extends { avgScore: number }>(performers: T[]): { top: T[]; bottom: T[] } {
  return {
    top: performers.filter((p) => p.avgScore >= TOP_PERFORMER_MIN),
    bottom: performers.filter((p) => p.avgScore < ATTENTION_BELOW),
  };
}
