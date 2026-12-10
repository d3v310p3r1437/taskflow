// Relative time in Mongolian, built by hand: Intl.RelativeTimeFormat("mn") differs between Node
// ("5 минутын өмнө") and browsers without Mongolian ICU data ("-5 min"), which broke hydration (RM-15).
const UNITS: [limit: number, size: number, word: string][] = [
  [3600,     60,       "минутын"],
  [86400,    3600,     "цагийн"],
  [2592000,  86400,    "өдрийн"],
  [31536000, 2592000,  "сарын"],
];

export function timeAgo(date: Date): string {
  const diffSec = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "дөнгөж сая";
  for (const [limit, size, word] of UNITS) {
    if (diffSec < limit) {
      const n = Math.round(diffSec / size);
      if (word === "өдрийн" && n === 1) return "өчигдөр";
      return `${n} ${word} өмнө`;
    }
  }
  return `${Math.round(diffSec / 31536000)} жилийн өмнө`;
}
