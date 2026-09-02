const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Буруу форматтай id-г Postgres руу давуулахгүй (22P02 алдаа + консол шуугиан) — эрт
 *  ойлгомжтой "олдсонгүй" мессежээр буцаах боломж олгоно. Бүх wordsearch server action
 *  (wordsearch.ts, wordsearch-play.ts, wordsearch-report.ts) ХУВААЛЦДАГ. */
export function isValidUuid(id: string): boolean {
  return UUID_RE.test(id);
}
