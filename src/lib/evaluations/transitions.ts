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
  return { ok: true, newStatus: input.status === "initiated" ? "self_evaluated" : input.status };
}

export type FinalizeCheck = { ok: true; wasCompleted: boolean } | { ok: false; error: string };

export function checkFinalize(input: { status: string; employeeUserId: string; sessionUserId: string }): FinalizeCheck {
  if (input.employeeUserId === input.sessionUserId) {
    return { ok: false, error: "Өөрийн үнэлгээг эцэслэх боломжгүй." };
  }
  return { ok: true, wasCompleted: input.status === "completed" };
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

/** Dashboard: эрэмбэлэгдсэн жагсаалтыг эхний 5 (Шилдэг) ба үлдсэн (Анхаарал шаардсан) болгон хуваана. */
export function splitPerformers<T>(performers: T[]): { top: T[]; bottom: T[] } {
  return {
    top: performers.slice(0, 5),
    bottom: performers.length > 5 ? performers.slice(5) : [],
  };
}
