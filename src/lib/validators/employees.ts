import { z } from "zod";
import { m } from "./messages";

const REGISTER_NO_REGEX = /^[А-ЯӨҮ]{2}[0-9]{8}$/;

// ── re-usable helpers ────────────────────────────────────────
const optStr = (max: number) =>
  z.string().max(max, m.max(max)).optional().or(z.literal(""));

// Optional enum — accepts the enum values OR empty string (treated as undefined)
function optEnum<T extends string>(vals: readonly [T, ...T[]]) {
  return z
    .union([z.enum(vals as [T, ...T[]]), z.literal("")])
    .optional()
    .transform((v): T | undefined => (v === "" || v === undefined ? undefined : v));
}

// ── user fields (authoritative in users table) ───────────────
export const employeeUserSchema = z.object({
  lastName:   z.string().min(1, m.required).max(100, m.max(100)),
  firstName:  z.string().min(1, m.required).max(100, m.max(100)),
  registerNo: z.string().min(1, m.required).regex(REGISTER_NO_REGEX, m.registerNo),
  phone:      z.string().max(20, m.max(20)).optional().or(z.literal("")),
  email:      z.string().min(1, m.required).email(m.email),
});

// ── profile-only fields (employee_profiles table) ────────────
export const employeeProfileSchema = z.object({
  citizenship:              optStr(100),
  clanName:                 optStr(100),
  gender:                   optEnum(["male", "female"] as const),
  birthDate:                optStr(10),
  ethnicity:                optStr(100),
  birthProvince:            optStr(100),
  birthSum:                 optStr(100),
  permanentAddress:         z.string().optional().or(z.literal("")),
  permanentLat:             z.preprocess(
    (v) => (v === "" || v == null) ? undefined : Number(v),
    z.number().min(-90).max(90).optional()
  ),
  permanentLng:             z.preprocess(
    (v) => (v === "" || v == null) ? undefined : Number(v),
    z.number().min(-180).max(180).optional()
  ),
  temporaryAddress:         z.string().optional().or(z.literal("")),
  phone2:                   optStr(20),
  emergencyContactName:     optStr(100),
  emergencyContactRelation: optStr(100),
  emergencyContactPhone:    optStr(20),
  maritalStatus:            optEnum(["single", "married", "other"] as const),
  socialInsuranceNo:        optStr(20),
  profileStatus:            z.enum(["active", "archive"]).default("active"),
});

// ── combined schemas ─────────────────────────────────────────
export const employeeCreateSchema = employeeUserSchema
  .merge(employeeProfileSchema)
  .extend({ initialPassword: z.string().min(8, m.min(8)).max(100, m.max(100)) });

export const employeeUpdateSchema = employeeUserSchema.merge(employeeProfileSchema);

export type EmployeeCreateValues = z.output<typeof employeeCreateSchema>;
export type EmployeeUpdateValues = z.output<typeof employeeUpdateSchema>;
