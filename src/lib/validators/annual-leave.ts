import { z } from "zod";
import { m } from "./messages";
import { ubToday } from "@/lib/utils/tz";

export const requestLeaveSchema = z.object({
  startDate: z.string().min(1, m.required).regex(/^\d{4}-\d{2}-\d{2}$/, m.dateInvalid),
  workDays:  z.coerce.number().int().min(1, "Ядаж 1 ажлын өдөр шаардлагатай.").max(365, m.max(365)),
  reason:    z.string().max(500, m.max(500)).optional(),
  // RM-04: optional substitute for the leave (empty select → undefined)
  substituteUserId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid(m.uuid).optional()),
}).refine(
  (d) => d.startDate >= ubToday(),
  { message: "Өнгөрсөн огноогоор амралт хүсэх боломжгүй.", path: ["startDate"] },
);

export const rejectLeaveSchema = z.object({
  id:         z.string().uuid(m.uuid),
  reviewNote: z.string().min(1, m.required).max(500, m.max(500)),
});

export const grantLeaveSchema = z.object({
  employeeId:    z.string().uuid(m.uuid),
  startDate:     z.string().min(1, m.required).regex(/^\d{4}-\d{2}-\d{2}$/, m.dateInvalid),
  endDate:       z.string().min(1, m.required).regex(/^\d{4}-\d{2}-\d{2}$/, m.dateInvalid),
  reason:        z.string().max(500, m.max(500)).optional(),
  forceOverride: z.boolean().optional(),
}).refine(
  (d) => d.endDate >= d.startDate,
  { message: "Дуусах огноо эхлэх огнооноос өмнө байж болохгүй.", path: ["endDate"] },
);

export const cancelLeaveByHrSchema = z.object({
  id:         z.string().uuid(m.uuid),
  cancelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, m.dateInvalid).optional(),
});

export type RequestLeaveInput = z.output<typeof requestLeaveSchema>;
export type RejectLeaveInput        = z.output<typeof rejectLeaveSchema>;
export type GrantLeaveInput         = z.output<typeof grantLeaveSchema>;
export type CancelLeaveByHrInput    = z.output<typeof cancelLeaveByHrSchema>;
