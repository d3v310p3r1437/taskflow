const rtf = new Intl.RelativeTimeFormat("mn", { numeric: "auto" });

const THRESHOLDS: [number, Intl.RelativeTimeFormatUnit][] = [
  [60,        "second"],
  [3600,      "minute"],
  [86400,     "hour"],
  [2592000,   "day"],
  [31536000,  "month"],
];

export function timeAgo(date: Date): string {
  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  let prev = 1;
  for (const [limit, unit] of THRESHOLDS) {
    if (diffSec < limit) return rtf.format(-Math.round(diffSec / prev), unit);
    prev = limit;
  }
  return rtf.format(-Math.round(diffSec / 31536000), "year");
}
