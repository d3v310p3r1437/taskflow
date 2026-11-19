export type DayStat = { date: string; acked: number; total: number; pct: number };

export function generateDates(start: string, end: string): string[] {
  const dates: string[] = [];
  const s = new Date(start + "T00:00:00Z");
  const e = new Date(end + "T00:00:00Z");
  const c = new Date(s);
  while (c <= e) {
    dates.push(c.toISOString().split("T")[0]);
    c.setUTCDate(c.getUTCDate() + 1);
  }
  return dates;
}

/** Saturday/Sunday for a "YYYY-MM-DD" date (calendar, timezone-free). */
function isWeekend(date: string): boolean {
  const dow = new Date(date + "T00:00:00Z").getUTCDay();
  return dow === 0 || dow === 6;
}

/**
 * daily-briefing.ts getBriefingReport-ийн хувийн тооцоо. BRIEF-003: the average counts only past
 * working days (today included) — future days, weekends and public holidays would drag it to 0.
 */
export function calcBriefingStats(
  dates: string[],
  dayAckCount: Map<string, number>,
  totalEmployees: number,
  today: string,
  holidays: ReadonlySet<string> = new Set(),
) {
  const dailyStats: DayStat[] = dates.map((date) => {
    const acked = dayAckCount.get(date) ?? 0;
    const pct = totalEmployees > 0 ? Math.round((acked / totalEmployees) * 100) : 0;
    return { date, acked, total: totalEmployees, pct };
  });
  const datesWithEmployees = dailyStats.filter((d) => d.total > 0 && d.date <= today && !isWeekend(d.date) && !holidays.has(d.date));
  const avgPct = datesWithEmployees.length > 0
    ? Math.round(datesWithEmployees.reduce((s, d) => s + d.pct, 0) / datesWithEmployees.length)
    : 0;
  const todayStat = dailyStats.find((d) => d.date === today);
  const todayAcked = todayStat?.acked ?? 0;
  const todayPct = todayStat != null ? todayStat.pct : null;
  return { dailyStats, avgPct, todayAcked, todayPct };
}
