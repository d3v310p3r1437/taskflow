import type { AttendanceSettings } from "./types";

export const DEFAULT_ATTENDANCE_SETTINGS: AttendanceSettings = {
  defaultStart: "09:00",
  defaultEnd: "18:00",
  workWeekdays: [1, 2, 3, 4, 5],
  lateGraceMin: 0,
  earlyGraceMin: 0,
  defaultBreakMin: 60,
  qrOnly: false,
  methods: { web: true, qr: true, import: true },
};
