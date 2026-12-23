export type AttendanceSettings = {
  defaultStart: string; // "HH:MM"
  defaultEnd: string;
  workWeekdays: number[]; // ISO: 1 = Mon … 7 = Sun
  lateGraceMin: number;
  earlyGraceMin: number;
  defaultBreakMin: number;
  qrOnly: boolean;
  methods: { web: boolean; qr: boolean; import: boolean };
};

export type PunchSource = "web" | "qr" | "import" | "correction" | "device";

export type ExpectedDay = {
  date: string; // yyyy-MM-dd (UB)
  kind: "work" | "day_off" | "holiday" | "leave" | "trip";
  start?: Date;
  end?: Date; // night shift: next day
  breakMin: number;
  source: "schedule" | "default";
};

export type Punch = { at: Date; source: PunchSource };

export type Correction = { date: string; in?: Date; out?: Date };

export type DayStatus =
  | "present"
  | "late"
  | "early_leave"
  | "late_early"
  | "absent"
  | "incomplete"
  | "pending"
  | "day_off"
  | "holiday"
  | "leave"
  | "trip";

export type DayResult = {
  date: string;
  status: DayStatus;
  firstIn?: Date;
  lastOut?: Date;
  lateMin: number;
  earlyMin: number;
  workedMin: number;
  overtimeMin: number;
  sources: PunchSource[];
};
