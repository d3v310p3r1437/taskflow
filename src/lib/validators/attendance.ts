import { z } from "zod";
import { m } from "./messages";

export const punchDirectionSchema = z.enum(["in", "out"], { message: m.required });
export type PunchWebInput = z.output<typeof punchDirectionSchema>;

export const monthSchema = z
  .string({ message: m.required })
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Сарын формат буруу байна (YYYY-MM).");

// ── Settings / device ids / import (MP-01, attendance:manage) ──────────────────────────────────

const hhmm = z
  .string({ message: m.required })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Цагийн формат буруу байна (HH:MM).");

const boundedInt = (min: number, max: number) =>
  z.coerce.number({ message: m.number }).int(m.integer).min(min, m.minNumber(min)).max(max, m.maxNumber(max));

export const attendanceSettingsSchema = z
  .object({
    defaultStart: hhmm,
    defaultEnd: hhmm,
    workWeekdays: z
      .array(z.coerce.number().int(m.integer).min(1, m.enum).max(7, m.enum), { message: m.required })
      .min(1, "Хамгийн багадаа нэг ажлын өдөр сонгоно уу.")
      .transform((a) => [...new Set(a)].sort((x, y) => x - y)),
    lateGraceMin: boundedInt(0, 120),
    earlyGraceMin: boundedInt(0, 120),
    defaultBreakMin: boundedInt(0, 180),
    qrOnly: z.boolean({ message: m.required }),
    methods: z.object({ web: z.boolean(), qr: z.boolean(), import: z.boolean() }),
  })
  .superRefine((v, ctx) => {
    if (v.defaultStart === v.defaultEnd) {
      ctx.addIssue({ code: "custom", path: ["defaultEnd"], message: "Дуусах цаг эхлэх цагтай ижил байж болохгүй." });
    }
    if (v.qrOnly && !v.methods.qr) {
      ctx.addIssue({ code: "custom", path: ["qrOnly"], message: "«Зөвхөн QR-аар» бол QR бүртгэл идэвхтэй байх ёстой." });
    }
  });
export type AttendanceSettingsInput = z.output<typeof attendanceSettingsSchema>;

export const deviceUserSchema = z.object({
  userId: z.string({ message: m.required }).uuid(m.uuid),
  deviceUserId: z
    .string({ message: m.required })
    .trim()
    .min(1, m.required)
    .max(64, m.max(64))
    .nullable(),
});

const optCol = z.coerce.number({ message: m.number }).int(m.integer).min(0, m.enum).max(63, m.enum).optional();

export const importMappingSchema = z.object({
  deviceIdCol: z.coerce.number({ message: m.number }).int(m.integer).min(0, m.enum).max(63, m.enum),
  dateTimeCol: optCol,
  dateCol: optCol,
  timeCol: optCol,
  hasHeader: z.boolean({ message: m.required }),
});
