/**
 * «Хугацаа хэтэрсэн даалгавар» window: once per person per day (Ulaanbaatar) on each device.
 * Kept in the browser: it is only a reminder, the overdue count stays on the home page and in /tasks.
 */
import { ubToday } from "@/lib/utils/tz";

type Store = Pick<Storage, "getItem" | "setItem">;
const keyOf = (userId: string) => `overdue-seen:${userId}`;

/** True the first time it is asked on a day, and remembers it. null (storage blocked): the caller decides. */
export function claimOverdueReminder(store: () => Store, userId: string, now: Date = new Date()): boolean | null {
  try {
    const s = store(), today = ubToday(now);
    if (s.getItem(keyOf(userId)) === today) return false;
    s.setItem(keyOf(userId), today);
    return true;
  } catch {
    return null;
  }
}
