/** Push messages: what kind a notification is, when to stay quiet, where the server may send. Pure, client-safe. */
import { UB_TZ } from "@/lib/utils/tz";

export const PUSH_CATEGORIES = ["tasks", "requests", "chat", "news", "safety", "other"] as const;
export type PushCategory = (typeof PUSH_CATEGORIES)[number];
export const PUSH_CATEGORY_LABELS: Record<PushCategory, { label: string; hint: string }> = {
  tasks: { label: "Даалгавар, хурлын үүрэг", hint: "Шинэ үүрэг, хугацаа дөхөх, буцаагдах, төлөвлөгөөний биелэлт" },
  requests: { label: "Хүсэлт, шийдвэр", hint: "Амралт, томилолт, ирцийн засвар: танаас хүлээж буй ба таны хүсэлтийн хариу" },
  chat: { label: "Чат", hint: "Танд шууд бичсэн, эсвэл таныг дурдсан зурвас" },
  news: { label: "Зарлал, захидал, журам", hint: "Шинэ зарлал, албан захидал, танилцах журам, судалгаа" },
  safety: { label: "ХАБЭА", hint: "Зөрчил, осол, арга хэмжээ" },
  other: { label: "Бусад", hint: "Тест, үнэлгээ, өргөдөл, цол гэх мэт" },
};

const RULES: [RegExp, PushCategory][] = [
  [/^(task_|meeting_|plan$)/, "tasks"],
  [/^(leave_|trip_|attendance_|change_request_|service_request|delegation)/, "requests"],
  [/^chat_/, "chat"],
  [/^(announcement|letter|policy|feed_|survey)/, "news"],
  [/^safety/, "safety"],
];
export const categoryOf = (type: string): PushCategory => RULES.find(([re]) => re.test(type))?.[1] ?? "other";

export type PushPreferences = { muted: PushCategory[]; quietFrom: number | null; quietTo: number | null };
export const DEFAULT_PUSH_PREFERENCES: PushPreferences = { muted: [], quietFrom: 22, quietTo: 7 };

const hourFmt = new Intl.DateTimeFormat("en-GB", { timeZone: UB_TZ, hour: "2-digit", hourCycle: "h23" });
/** Quiet from the start hour until the end hour, also across midnight (Ulaanbaatar time). */
export function isQuiet({ quietFrom: from, quietTo: to }: Pick<PushPreferences, "quietFrom" | "quietTo">, now: Date): boolean {
  if (from === null || to === null || from === to) return false;
  const h = Number(hourFmt.format(now));
  return from < to ? h >= from && h < to : h >= from || h < to;
}

const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^(.+\.)?push\.apple\.com$/, /^(.+\.)?push\.services\.mozilla\.com$/, /^(.+\.)?notify\.windows\.com$/];
/** The browser names the address our server then calls: only the known push services, never an internal host (SSRF). */
export function isPushEndpoint(value: string): boolean {
  let u: URL;
  try { u = new URL(value); } catch { return false; }
  return u.protocol === "https:" && u.port === "" && !u.username && !u.password && PUSH_HOSTS.some((re) => re.test(u.hostname));
}
