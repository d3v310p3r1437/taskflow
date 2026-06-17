import { z } from "zod";
import { m } from "./messages";
import {
  POSITION_CATEGORIES,
  POSITION_TYPES,
  APPOINTMENT_TYPES,
  APPOINTMENT_SUBTYPES,
  TERMINATION_TYPES,
  LEAVE_TYPES,
} from "@/db/schema/employee-employment";

const optStr = (max: number) =>
  z.string().max(max, m.max(max)).optional().or(z.literal("")).transform(v => v || undefined);

const optDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD хэлбэрт огноо оруулна уу.")
  .optional()
  .or(z.literal(""))
  .transform(v => v || undefined);

const reqDate = z
  .string()
  .min(1, m.required)
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD хэлбэрт огноо оруулна уу.");

// ── Employment History ─────────────────────────────────────────
export const employmentHistorySchema = z.object({
  id:               z.string().uuid().optional(),
  organizationName: z.string().min(1, m.required).max(300, m.max(300)),
  unitName:         optStr(300),
  positionName:     z.string().min(1, m.required).max(300, m.max(300)),
  positionCategory: z.enum(POSITION_CATEGORIES).optional().or(z.literal("")).transform(v => v || undefined),
  positionType:     z.enum(POSITION_TYPES).optional().or(z.literal("")).transform(v => v || undefined),
  startDate:        reqDate,
  startOrderNo:     optStr(100),
  endDate:          optDate,
  endOrderNo:       optStr(100),
  reason:           optStr(1000),
  isCurrent:        z.boolean().default(false),
  isInternal:       z.boolean().default(false),
  orderFileUrl:     optStr(500),
});

export type EmploymentHistoryInput = z.output<typeof employmentHistorySchema>;

// ── Appointment ───────────────────────────────────────────────
export const appointmentSchema = z.object({
  id:                 z.string().uuid().optional(),
  appointmentType:    z.enum(APPOINTMENT_TYPES, { message: m.enum }).default("tomilgoo"),
  appointmentSubtype: z.enum(APPOINTMENT_SUBTYPES).optional().or(z.literal("")).transform(v => v || undefined),
  orgUnitId:          z.string().uuid(m.uuid).optional().or(z.literal("")).transform(v => v || undefined),
  positionId:         z.string().uuid(m.uuid).optional().or(z.literal("")).transform(v => v || undefined),
  rankOrTitle:        optStr(200),
  appointedDate:      reqDate,
  orderNo:            optStr(100),
  orderFileUrl:       optStr(500),
  endDate:            optDate,
  isCurrent:          z.boolean().default(false),
  coversUserId:       z.string().uuid(m.uuid).optional().or(z.literal("")).transform(v => v || undefined),
});

export type AppointmentInput = z.output<typeof appointmentSchema>;

// ── Terminate (Гарах бүх төрөл) ──────────────────────────────
export const terminateSchema = z.object({
  appointmentId:   z.string().uuid(),
  terminationType: z.enum(TERMINATION_TYPES).default("dismissed"),
  endDate:         reqDate,
  endOrderNo:      optStr(100),
  reason:          optStr(1000),
});
export type TerminateInput = z.output<typeof terminateSchema>;

// Backward compat alias
export const dismissSchema = terminateSchema;
export type DismissInput = TerminateInput;

// ── Start Leave (Түр чөлөө эхлэх) ────────────────────────────
export const startLeaveSchema = z.object({
  appointmentId:   z.string().uuid(),
  leaveType:       z.enum(LEAVE_TYPES, { message: m.required }),
  startDate:       reqDate,
  expectedEndDate: optDate,
  orderNo:         optStr(100),
  orderDate:       optDate,
  orderFileUrl:    optStr(500),
  reason:          optStr(1000),
});
export type StartLeaveInput = z.output<typeof startLeaveSchema>;

// ── Return from Leave (Эргэн орох) ───────────────────────────
export const returnFromLeaveSchema = z.object({
  leaveId:                    z.string().uuid(),
  actualEndDate:              reqDate,
  orderNo:                    optStr(100),
  terminateSubstituteApptId:  z.string().uuid().optional().or(z.literal("")).transform(v => v || undefined),
});
export type ReturnFromLeaveInput = z.output<typeof returnFromLeaveSchema>;

// ── Transfer (Шилжүүлэх) ─────────────────────────────────────
export const transferSchema = z.object({
  appointmentId:    z.string().uuid(),
  endDate:          reqDate,
  endOrderNo:       optStr(100),
  newOrgUnitId:     z.string().uuid(m.uuid).optional().or(z.literal("")).transform(v => v || undefined),
  newPositionId:    z.string().uuid(m.uuid).optional().or(z.literal("")).transform(v => v || undefined),
  newAppointedDate: reqDate,
  newOrderNo:       optStr(100),
  newSubtype:       z.enum(APPOINTMENT_SUBTYPES).optional().or(z.literal("")).transform(v => v || undefined),
});
export type TransferInput = z.output<typeof transferSchema>;

// ── Change Position (Албан тушаал өөрчлөх) ───────────────────
export const changePositionSchema = z.object({
  appointmentId: z.string().uuid(),
  appointedDate: reqDate,
  endOrderNo:    optStr(100),
  newPositionId: z.string().uuid(m.uuid).optional().or(z.literal("")).transform(v => v || undefined),
  newOrderNo:    optStr(100),
  newSubtype:    z.enum(APPOINTMENT_SUBTYPES).optional().or(z.literal("")).transform(v => v || undefined),
});
export type ChangePositionInput = z.output<typeof changePositionSchema>;
