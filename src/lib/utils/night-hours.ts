/** Returns minutes from midnight for an "HH:MM" or "HH:MM:SS" time string. */
function toMinutes(time: string): number {
  const parts = time.split(":");
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

// Three disjoint night windows expressed in absolute minutes from midnight.
// Window 3 uses a +24h offset so overnight shifts (where end < start) compare cleanly
// in the same coordinate space. Being disjoint means no double-counting is possible
// regardless of shift length: a minute can belong to at most one window.
const NIGHT_WINDOWS: [number, number][] = [
  [0,           6 * 60], // 00:00–06:00 same day
  [22 * 60, 24 * 60],   // 22:00–24:00 same day
  [24 * 60,  30 * 60],  // 00:00–06:00 next day (offset by 24 h for overnight shifts)
];

/**
 * Returns the overlap in hours between a shift and the night window (22:00–06:00).
 * Overnight shifts (endTime ≤ startTime, e.g. 22:00→06:00) are handled by adding
 * 1440 minutes to endTime so the interval is continuous in absolute space.
 * Accepts "HH:MM" or "HH:MM:SS" strings (as stored by PostgreSQL time columns).
 */
export function calcNightHours(startTime: string, endTime: string): number {
  let start = toMinutes(startTime);
  let end   = toMinutes(endTime);
  if (end <= start) end += 1440; // crosses midnight

  let nightMinutes = 0;
  for (const [wStart, wEnd] of NIGHT_WINDOWS) {
    const lo = Math.max(start, wStart);
    const hi = Math.min(end, wEnd);
    if (hi > lo) nightMinutes += hi - lo;
  }
  return Math.round((nightMinutes / 60) * 100) / 100;
}
