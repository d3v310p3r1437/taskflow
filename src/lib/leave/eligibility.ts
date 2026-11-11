/** Ээлжийн амралтын эрхийн цэвэр дүрмүүд (annual-leave.ts-аас гаргасан, ажиллагаа ижил). */

export function addMonths(d: Date, n: number): Date {
  const r = new Date(d);
  r.setMonth(r.getMonth() + n);
  return r;
}

/** 10 сарын дүрэм: ажилд орсноос хойш 10 сар. eligibleFrom > today бол эрх үүсээгүй. */
export function tenureEligibleFrom(earliestApt: string): Date {
  return addMonths(new Date(earliestApt + "T00:00:00"), 10);
}

/** 6 сарын зайн дүрэм: сүүлийн амралтын төгсгөлөөс 6 сарын дараах огноо. */
export function gapNextEligible(lastLeaveEnd: string): Date {
  return addMonths(new Date(lastLeaveEnd + "T00:00:00"), 6);
}

/** 10 сарын дүрэм зөрчигдөж байгаа эсэх (today нь 00:00 болгосон байх). */
export function violatesTenureRule(earliestApt: string, today: Date): boolean {
  return tenureEligibleFrom(earliestApt) > today;
}

/** 6 сарын зайн дүрэм зөрчигдөж байгаа эсэх; compareDate = өнөөдөр эсвэл хүсэлтийн эхлэх өдөр. */
export function violatesGapRule(lastLeaveEnd: string, compareDate: Date): boolean {
  return gapNextEligible(lastLeaveEnd) > compareDate;
}

/** approved/pending мөрүүдийн нийлбэр. */
export function sumYearUsage(rows: { status: string; workDays: number }[]) {
  let usedDays = 0;
  let pendingDays = 0;
  for (const r of rows) {
    if (r.status === "approved") usedDays += r.workDays;
    else pendingDays += r.workDays;
  }
  return { usedDays, pendingDays };
}
