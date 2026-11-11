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

/** daily-briefing.ts getBriefingReport-ийн хувийн тооцоо (ажиллагаа хэвээр). */
export function calcBriefingStats(
  dates: string[],
  dayAckCount: Map<string, number>,
  totalEmployees: number,
  today: string,
) {
  const dailyStats: DayStat[] = dates.map((date) => {
    const acked = dayAckCount.get(date) ?? 0;
    const pct = totalEmployees > 0 ? Math.round((acked / totalEmployees) * 100) : 0;
    return { date, acked, total: totalEmployees, pct };
  });
  const datesWithEmployees = dailyStats.filter((d) => d.total > 0);
  const avgPct = datesWithEmployees.length > 0
    ? Math.round(datesWithEmployees.reduce((s, d) => s + d.pct, 0) / datesWithEmployees.length)
    : 0;
  const todayStat = dailyStats.find((d) => d.date === today);
  const todayAcked = todayStat?.acked ?? 0;
  const todayPct = todayStat != null ? todayStat.pct : null;
  return { dailyStats, avgPct, todayAcked, todayPct };
}
