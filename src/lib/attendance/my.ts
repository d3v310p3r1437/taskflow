/** "My attendance" read model (MP-01): today's card and a month table for the signed-in user. Not "use server". */
import { loadAttendanceDetailed, getAttendanceSettings, type AttendanceDay } from "./load";
import { monthRange } from "./dates";
import { ubToday } from "@/lib/utils/tz";
import type { DayResult, ExpectedDay } from "./types";

export type MyToday = { expected: ExpectedDay; result: DayResult; canWeb: boolean; canQr: boolean; qrOnly: boolean };

export async function loadMyToday(orgId: string, userId: string, now: Date = new Date()): Promise<MyToday> {
  const today = ubToday(now);
  const [map, settings] = await Promise.all([
    loadAttendanceDetailed(orgId, [userId], today, today, now),
    getAttendanceSettings(orgId),
  ]);
  const day = map.get(userId)?.[0];
  if (!day) throw new Error("attendance: today missing");
  return {
    expected: day.expected,
    result: day.result,
    qrOnly: settings.qrOnly,
    canQr: settings.methods.qr,
    canWeb: settings.methods.web && !settings.qrOnly,
  };
}

export async function loadMyMonth(orgId: string, userId: string, month: string, now: Date = new Date()): Promise<AttendanceDay[]> {
  const { from, to } = monthRange(month);
  const map = await loadAttendanceDetailed(orgId, [userId], from, to, now);
  return map.get(userId) ?? [];
}
