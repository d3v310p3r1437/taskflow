/**
 * "Өдрийн цаг" = total − night, never negative (Q-54: a break inside the night window is not taken
 * off the night hours, so night may exceed the worked total — e.g. 22:00–06:00 with a 1 h break).
 */
export function calcDayHours(totalHours: number, nightHours: number): number {
  return Math.max(0, Math.round((totalHours - nightHours) * 100) / 100);
}
