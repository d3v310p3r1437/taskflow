import { z } from "zod";
import { m } from "./messages";

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
const timeMsg = "HH:MM форматаар оруулна уу. (жишээ: 08:00)";

/** Compute work hours from time strings and break. Handles overnight shifts (end < start). */
export function computeWorkHours(startTime: string, endTime: string, breakMinutes: number): number {
  const toMin = (t: string) => {
    const [h, mm] = t.split(":").map(Number);
    return h * 60 + (mm ?? 0);
  };
  let start = toMin(startTime);
  let end = toMin(endTime);
  if (end <= start) end += 24 * 60; // overnight
  const work = end - start - Math.max(0, breakMinutes);
  return Math.max(0, Math.round((work / 60) * 100) / 100);
}

export const createShiftTypeSchema = z.object({
  name:         z.string().min(1, m.required).max(100, m.max(100)),
  startTime:    z.string().regex(timeRegex, timeMsg),
  endTime:      z.string().regex(timeRegex, timeMsg),
  breakMinutes: z.coerce.number().int(m.integer).min(0, m.minNumber(0)).max(480, m.maxNumber(480)),
  isRotating:   z.boolean().default(false),
  workHours:    z.coerce.number().min(0.1, m.minNumber(0.1)).max(24, m.maxNumber(24)),
  color:        z.string().regex(/^#[0-9a-fA-F]{6}$/, m.hexColor).optional().or(z.literal("")),
});
export type CreateShiftTypeInput = z.output<typeof createShiftTypeSchema>;

export const updateShiftTypeSchema = createShiftTypeSchema;
export type UpdateShiftTypeInput = z.output<typeof updateShiftTypeSchema>;

export const assignPositionShiftSchema = z.object({
  positionId:  z.string().uuid(m.uuid),
  shiftTypeId: z.string().uuid(m.uuid).nullable(),
});
export type AssignPositionShiftInput = z.output<typeof assignPositionShiftSchema>;

// U-18: extra shift types a position may work (replaces the whole set)
export const setPositionAllowedShiftsSchema = z.object({
  positionId:   z.string().uuid(m.uuid),
  shiftTypeIds: z.array(z.string().uuid(m.uuid)).max(100, "Хэт олон цагийн төрөл сонгосон байна."),
});
export type SetPositionAllowedShiftsInput = z.output<typeof setPositionAllowedShiftsSchema>;

export const setEmployeeShiftSettingSchema = z.object({
  employeeId:      z.string().uuid(m.uuid),
  // "" (empty select) → treated as null (no override) in server action
  shiftTypeId:     z.string().uuid(m.uuid).or(z.literal("")).nullable().optional(),
  customStartTime: z.string().regex(timeRegex, timeMsg).nullable().optional().or(z.literal("")),
  customEndTime:   z.string().regex(timeRegex, timeMsg).nullable().optional().or(z.literal("")),
});
export type SetEmployeeShiftSettingInput = z.output<typeof setEmployeeShiftSettingSchema>;
