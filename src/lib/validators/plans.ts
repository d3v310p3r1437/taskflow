import { z } from "zod";
import { m } from "./messages";

export const planFormSchema = z.object({
  title: z.string().min(1, m.required).max(255, m.max(255)),
  description: z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
  periodType: z.enum(["yearly", "quarterly", "monthly"], { message: m.enum }),
  periodYear: z.coerce
    .number({ message: m.number })
    .int(m.integer)
    .min(2000, m.minNumber(2000))
    .max(2100, m.maxNumber(2100)),
  periodQuarter: z.coerce
    .number({ message: m.number })
    .int(m.integer)
    .min(1, m.minNumber(1))
    .max(4, m.maxNumber(4))
    .optional()
    .nullable(),
  periodMonth: z.coerce
    .number({ message: m.number })
    .int(m.integer)
    .min(1, m.minNumber(1))
    .max(12, m.maxNumber(12))
    .optional()
    .nullable(),
  // Empty string from <select> → null (org-level plan); non-empty must be valid UUID
  orgUnitId: z.preprocess(
    (v) => (!v || v === "") ? null : v,
    z.string().uuid(m.uuid).nullable()
  ),
  startDate: z.string().min(1, m.required),
  endDate: z.string().min(1, m.required),
  usesWeighting: z.boolean(),
  status: z.enum(["draft", "active", "closed"], { message: m.enum }),
});

export type PlanFormValues = z.output<typeof planFormSchema>;

export const planCreateSchema = planFormSchema.extend({
  organizationId: z.string().uuid(m.uuid),
  createdBy: z.string().uuid(m.uuid),
});

export const planUpdateSchema = planFormSchema;

export type PlanCreateInput = z.output<typeof planCreateSchema>;
export type PlanUpdateInput = z.output<typeof planUpdateSchema>;

export const changePlanStatusSchema = z.object({
  planId: z.string().uuid(m.uuid),
  status: z.enum(["draft", "active", "closed"], { message: m.enum }),
});

export type ChangePlanStatusInput = z.output<typeof changePlanStatusSchema>;
