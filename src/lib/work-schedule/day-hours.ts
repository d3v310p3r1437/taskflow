/** ScheduleReportClient-ийн "Өдрийн цаг" = нийт - шөнө (ажиллагаа хэвээр, сөрөг болж болно). */
export function calcDayHours(totalHours: number, nightHours: number): number {
  return Math.round((totalHours - nightHours) * 100) / 100;
}
