import { z } from "zod";
import { m } from "./messages";
import { isValidDateStr } from "@/lib/utils/tz";

export const MAX_POLICY_BODY = 100_000;
const optionalText = (max: number) => z.string().trim().max(max, m.max(max)).optional().transform((v) => v || undefined);
const ids = z.array(z.string().uuid(m.uuid)).max(500, m.maxNumber(500)).default([]).transform((v) => [...new Set(v)]);
const id = z.string().uuid(m.uuid);

export const policyInfoSchema = z.object({
  title: z.string({ message: m.required }).trim().min(1, m.required).max(300, m.max(300)),
  code: optionalText(50),
  category: optionalText(100),
  ackDays: z.coerce.number({ message: m.number }).int("Бүхэл тоо оруулна уу.").min(1, m.minNumber(1)).max(365, m.maxNumber(365)),
  /** Everyone; otherwise the chosen units and positions together. */
  everyone: z.boolean(),
  unitIds: ids,
  positionIds: ids,
  includeSubunits: z.boolean().default(true),
});
export type PolicyInfo = z.output<typeof policyInfoSchema>;

export const policyVersionSchema = z.object({
  body: optionalText(MAX_POLICY_BODY),
  fileUrl: optionalText(1000),
  fileName: optionalText(255),
  changeNote: optionalText(1000),
  effectiveDate: z.string({ message: m.required }).min(1, m.required).refine(isValidDateStr, m.dateInvalid),
  requiresAck: z.boolean().default(true),
});
export type PolicyVersionInput = z.output<typeof policyVersionSchema>;

/** The form sends both parts at once. */
export const policyFormSchema = policyInfoSchema.extend(policyVersionSchema.shape);
export const createPolicySchema = policyFormSchema;
export const updatePolicyInfoSchema = policyInfoSchema.extend({ id });
export const savePolicyVersionSchema = policyVersionSchema.extend({ policyId: id });
export const policyIdSchema = z.object({ id });
export const ackPolicySchema = z.object({ policyId: id, versionId: id });
