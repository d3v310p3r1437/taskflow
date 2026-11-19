// Monthly schedule rules (pure — shared by server actions, UI and tests). Q-53 / Q-54 / D-29.

export const SCHEDULE_STATUSES = ["draft", "approved", "locked"] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

export const SCHEDULE_STATUS_LABELS: Record<ScheduleStatus, string> = {
  draft:    "Ноорог",
  approved: "Батлагдсан",
  locked:   "Түгжигдсэн",
};

/** Q-53: draft → approved → locked, one step at a time. */
export function nextScheduleStatus(from: string, action: "approve" | "lock"): ScheduleStatus | null {
  if (action === "approve" && from === "draft") return "approved";
  if (action === "lock" && from === "approved") return "locked";
  return null;
}

/**
 * Q-53 / D-29: who may change a cell. A locked month only with the organization-wide
 * schedule:manage (audited); draft/approved also with schedule:manage:unit for their own units.
 */
export function canEditScheduleCell(status: string, hasOrgScope: boolean): boolean {
  return status === "locked" ? hasOrgScope : true;
}

/** After approval every change is announced to the employee (ХТХ 87.1, Q-53). */
export function changeNeedsNotice(status: string): boolean {
  return status === "approved" || status === "locked";
}

/**
 * Q-54: a shift longer than a normal 12-hour long shift (ХТХ 92.3) — e.g. 24 h — is lawful only
 * with working-time summation; null when no warning is needed.
 */
export function longShiftWarning(workHours: number | null | undefined): string | null {
  if (!workHours || workHours <= 12) return null;
  return "Ажлын өдрийн үргэлжлэл 12 цагаас хэтэрч байна. Ийм ээлжийг ажлын цагийг нэгтгэн бодох журмаар (ХТХ 90) "
    + "зохион байгуулж, нэгтгэсэн цаг тооцоот хугацааны ердийн ажлын цагаас хэтэрвэл илүү цаг (91.1) гэж тооцно. "
    + "Дараалсан хоёр ажлын өдрийн хооронд 12-оос доошгүй цаг тасралтгүй амраана (95.1).";
}
