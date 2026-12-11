import { z } from "zod";
import { m } from "./messages";
import { PLAN_PERIOD_TYPE } from "@/db/schema/plans";

/** "2026-02-30" passes the regex but is not a date (Postgres would reject it with a 500). */
const isRealDate = (v: string) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

const optText = (max: number) =>
  z.string().trim().max(max, m.max(max)).optional().transform((v) => (v ? v : null));

/** Optional number field: "" / undefined → null (coerce would turn "" into 0). */
const optNumber = (schema: z.ZodNumber) =>
  z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number()])
    .transform((v) => (v === "" || v == null ? null : v))
    .pipe(schema.nullable());

export const planFormSchema = z
  .object({
    title:         z.string().trim().min(1, m.required).max(255, m.max(255)),
    description:   optText(5000),
    orgUnitId:     z.union([z.literal(""), z.string().uuid(m.uuid)]).optional().transform((v) => (v ? v : null)),
    periodType:    z.enum(PLAN_PERIOD_TYPE, { message: m.enum }),
    periodYear:    z.coerce.number({ message: m.number }).int(m.integer).min(2000, m.minNumber(2000)).max(2100, m.maxNumber(2100)),
    periodQuarter: optNumber(z.number().int(m.integer).min(1, m.minNumber(1)).max(4, m.maxNumber(4))),
    periodMonth:   optNumber(z.number().int(m.integer).min(1, m.minNumber(1)).max(12, m.maxNumber(12))),
    usesWeighting: z.boolean({ message: m.enum }).default(false),
  })
  .refine((d) => d.periodType !== "quarterly" || d.periodQuarter != null, { message: "Улирлыг сонгоно уу.", path: ["periodQuarter"] })
  .refine((d) => d.periodType !== "monthly" || d.periodMonth != null, { message: "Сарыг сонгоно уу.", path: ["periodMonth"] });
export type PlanFormValues = z.output<typeof planFormSchema>;

export const planItemSchema = z.object({
  planId:            z.string().uuid(m.uuid),
  parentId:          z.union([z.literal(""), z.string().uuid(m.uuid)]).optional().transform((v) => (v ? v : null)),
  title:             z.string().trim().min(1, m.required).max(500, m.max(500)),
  description:       optText(5000),
  baseline:          optText(5000),
  targetDescription: optText(5000),
  targetValue:       optNumber(z.number().positive("0-ээс их тоо оруулна уу.").max(999_999_999_999, m.maxNumber(999_999_999_999))),
  unitOfMeasure:     optText(50),
  weight:            z.coerce.number({ message: m.number }).min(0, m.minNumber(0)).max(100, m.maxNumber(100)).default(0),
  orderIndex:        z.coerce.number({ message: m.number }).int(m.integer).min(0, m.minNumber(0)).max(10_000, m.maxNumber(10_000)).default(0),
  ownerId:           z.union([z.literal(""), z.string().uuid(m.uuid)]).optional().transform((v) => (v ? v : null)),
  collaboratorIds:   z.array(z.string().uuid(m.uuid)).max(50, "Хамтрагч 50-аас ихгүй.").default([]),
  dueDate:           z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, m.dateInvalid).refine(isRealDate, m.dateInvalid)]).optional().transform((v) => (v ? v : null)),
});
export type PlanItemValues = z.output<typeof planItemSchema>;

export const fulfillmentSchema = z.object({
  planItemId:  z.string().uuid(m.uuid),
  actualValue: optNumber(z.number().min(0, m.minNumber(0)).max(999_999_999_999, m.maxNumber(999_999_999_999))),
  percentage:  optNumber(z.number().min(0, m.minNumber(0)).max(200, m.maxNumber(200))),
  note:        optText(5000),
  submit:      z.boolean({ message: m.enum }).default(false),
});
export type FulfillmentValues = z.output<typeof fulfillmentSchema>;

export const fulfillmentReviewSchema = z
  .object({
    decision: z.enum(["approved", "rejected"], { message: m.enum }),
    note:     optText(2000),
  })
  .refine((d) => d.decision !== "rejected" || !!d.note, { message: "Буцаах шалтгааныг бичнэ үү.", path: ["note"] });
export type FulfillmentReviewValues = z.output<typeof fulfillmentReviewSchema>;
