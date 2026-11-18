/** OKR төлөвийн цэвэр дүрмүүд (Q-49): мөчлөг ба зорилгын шилжилт, устгах нөхцөл. */

/** OKR-001: draft → active → closed; closed буцахгүй (зөвхөн reopenOkrCycle, audit-тай). */
export const OKR_CYCLE_TRANSITIONS: Record<string, readonly string[]> = {
  draft:  ["active"],
  active: ["closed"],
  closed: [],
};

export type Check = { ok: true } | { ok: false; error: string };

export function checkCycleTransition(from: string, to: string, otherActiveCount: number): Check {
  if (!(OKR_CYCLE_TRANSITIONS[from] ?? []).includes(to)) {
    return { ok: false, error: from === "closed" ? "Хаагдсан мөчлөгийг зөвхөн «Дахин нээх»-ээр нээнэ." : "Мөчлөгийн төлөвийг ингэж өөрчлөх боломжгүй." };
  }
  if (to === "active" && otherActiveCount > 0) return { ok: false, error: "Өөр идэвхтэй мөчлөг байна. Эхлээд түүнийг хаана уу." };
  return { ok: true };
}

/** OKR-001: хаагдсан мөчлөгийг дахин нээх (okr:manage, шалтгаан, нэг л active). */
export function checkReopenCycle(status: string, otherActiveCount: number): Check {
  if (status !== "closed") return { ok: false, error: "Зөвхөн хаагдсан мөчлөгийг дахин нээнэ." };
  if (otherActiveCount > 0) return { ok: false, error: "Өөр идэвхтэй мөчлөг байна. Эхлээд түүнийг хаана уу." };
  return { ok: true };
}

/** OKR-002: зорилгын төлөв — ижил төлөв рүү бичихгүй. */
export function checkObjectiveStatusChange(from: string, to: string): Check {
  if (from === to) return { ok: false, error: "Зорилго аль хэдийн энэ төлөвт байна." };
  return { ok: true };
}

/** OKR-002: ахицын (check-in) түүхтэй гол үр дүнг устгахгүй — түүх бүрмөсөн алга болно. */
export function checkDeleteKeyResult(checkinCount: number): Check {
  if (checkinCount > 0) return { ok: false, error: "Ахицын түүхтэй гол үр дүнг устгах боломжгүй." };
  return { ok: true };
}

/** OKR тайлангийн хүрээ (D-28): OKR-ийн өөрийн эрхээр, HR-ийн эрхээс зээлэхгүй. */
export function okrReportScope(perms: string[], superAdmin: boolean): "org" | "unit" | "self" {
  if (superAdmin || perms.includes("*") || perms.includes("okr:read") || perms.includes("okr:manage")) return "org";
  if (perms.includes("okr:read:unit") || perms.includes("okr:manage:unit")) return "unit";
  return "self";
}

/**
 * OKR-005: count each piece of work once. An objective's progress comes from its OWN key results;
 * only an objective without KRs derives it from its children (objectiveProgress) — so it counts
 * when it has KRs, or when it has no (in-scope) children. A KR-less parent is skipped (its children count).
 */
export function leafProgressValues<T extends { progress: number | null; keyResults: unknown[]; children: unknown[] }>(nodes: T[]): number[] {
  return nodes
    .filter((n) => n.keyResults.length > 0 || n.children.length === 0)
    .map((n) => n.progress)
    .filter((p): p is number => p != null);
}
