import { ubYear } from "@/lib/utils/tz";
import { reportPeriod } from "./report";

/** ?year=2026&quarter=2 → one reading for the page and the Excel export; nonsense falls back to this year. */
export function parseReportQuery(q: { year?: string | null; quarter?: string | null }, now = new Date()) {
  const current = ubYear(now), y = Number(q.year), k = Number(q.quarter);
  const year = Number.isInteger(y) && y >= 2000 && y <= current ? y : current;
  const quarter = [1, 2, 3, 4].includes(k) ? k : undefined;
  return { year, quarter, ...reportPeriod(year, quarter) };
}
