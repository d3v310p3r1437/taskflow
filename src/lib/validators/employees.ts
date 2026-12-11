import { z } from "zod";
import { m } from "./messages";
import { PENSION_BASIS } from "@/lib/hr/pension-basis";

const REGISTER_NO_REGEX = /^[А-ЯӨҮ]{2}[0-9]{8}$/;

// ── re-usable helpers ────────────────────────────────────────
const optStr = (max: number) =>
  z.string().max(max, m.max(max)).optional().or(z.literal(""));

// FormData sends "true"/"false" strings; also accept real booleans. Missing → false.
const boolFromForm = z.preprocess(
  (v) => v === true || v === "true" || v === "1",
  z.boolean(),
);

// Optional enum — accepts the enum values OR empty string (treated as undefined)
function optEnum<T extends string>(vals: readonly [T, ...T[]]) {
  return z
    .union([z.enum(vals as [T, ...T[]]), z.literal("")])
    .optional()
    .transform((v): T | undefined => (v === "" || v === undefined ? undefined : v));
}

// ── user fields (authoritative in users table) ───────────────
// registerNo нь base-д optional — Монгол/Гадаад нөхцөлийг superRefine шалгана.
export const employeeUserSchema = z.object({
  lastName:   z.string().min(1, m.required).max(100, m.max(100)),
  firstName:  z.string().min(1, m.required).max(100, m.max(100)),
  registerNo: z.string().max(20, m.max(20)).optional().or(z.literal("")),
  phone:      z.string().max(20, m.max(20)).optional().or(z.literal("")),
  email:      z.string().trim().toLowerCase().min(1, m.required).email(m.email), // AUTH-006
});

// ── profile-only fields (employee_profiles table) ────────────
export const employeeProfileSchema = z.object({
  isForeign:                boolFromForm,
  foreignDocumentNumber:    optStr(50),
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
  // RM-05: тэтгэврийн үндэслэл (ХН нийгмийн даатгалын баримтаар сонгоно)
  // No default: a caller that omits the field must not reset an existing concession.
  pensionBasis:             z.enum(PENSION_BASIS, { message: m.enum }).optional(),
  pensionEligibleDate:      z.string().regex(/^\d{4}-\d{2}-\d{2}$/, m.dateInvalid)
    .refine(isRealDate, m.dateInvalid).optional().or(z.literal("")),
});

// ── Монгол / Гадаад нөхцөлт шалгалт ──────────────────────────
// Монгол: register заавал + формат. Гадаад: register хоосон, төрсөн огноо/хүйс заавал.
function refineCitizenship(
  d: { isForeign: boolean; registerNo?: string; birthDate?: string; gender?: string },
  ctx: z.RefinementCtx,
) {
  refinePension(d as { pensionBasis?: string; pensionEligibleDate?: string }, ctx);
  if (d.isForeign) {
    if (!d.birthDate) ctx.addIssue({ code: "custom", path: ["birthDate"], message: m.required });
    if (!d.gender)    ctx.addIssue({ code: "custom", path: ["gender"],    message: m.required });
  } else {
    if (!d.registerNo) {
      ctx.addIssue({ code: "custom", path: ["registerNo"], message: m.required });
    } else if (!REGISTER_NO_REGEX.test(d.registerNo)) {
      ctx.addIssue({ code: "custom", path: ["registerNo"], message: m.registerNo });
    }
  }
}

// "2031-02-30" → false (the regex alone lets it through to a PG error).
function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  const y = Number(s.slice(0, 4));
  return !isNaN(d.getTime()) && d.toISOString().startsWith(s) && y >= 1950 && y <= 2100;
}

// RM-05: 5.1.7 нь насгүй тул эрх үүсэх огноо заавал.
function refinePension(d: { pensionBasis?: string; pensionEligibleDate?: string }, ctx: z.RefinementCtx) {
  if (d.pensionBasis === "5.1.7" && !d.pensionEligibleDate) {
    ctx.addIssue({ code: "custom", path: ["pensionEligibleDate"], message: m.required });
  }
}

// ── combined schemas ─────────────────────────────────────────
export const employeeCreateSchema = employeeUserSchema
  .merge(employeeProfileSchema)
  .extend({ initialPassword: z.string().min(8, m.min(8)).max(100, m.max(100)) })
  .superRefine(refineCitizenship);

export const employeeUpdateSchema = employeeUserSchema
  .merge(employeeProfileSchema)
  .superRefine(refineCitizenship);

export type EmployeeCreateValues = z.output<typeof employeeCreateSchema>;
export type EmployeeUpdateValues = z.output<typeof employeeUpdateSchema>;
