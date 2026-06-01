import { z } from "zod";
import { m } from "./messages";

export const planItemFormSchema = z.object({
  title: z.string().min(1, m.required).max(255, m.max(255)),
  description: z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
  baseline: z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
  targetDescription: z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
  targetValue: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : v),
    z.coerce.number({ message: m.number }).min(0, m.minNumber(0)).nullable()
  ),
  unitOfMeasure: z.string().max(50, m.max(50)).optional().or(z.literal("")),
  weight: z.coerce
    .number({ message: m.number })
    .min(0, m.minNumber(0))
    .max(100, m.maxNumber(100))
    .default(0),
  orderIndex: z.coerce
    .number({ message: m.number })
    .int(m.integer)
    .min(0, m.minNumber(0))
    .default(0),
  parentId: z.preprocess(
    (v) => (!v || v === "") ? null : v,
    z.string().uuid(m.uuid).nullable()
  ),
  ownerId: z.preprocess(
    (v) => (!v || v === "") ? null : v,
    z.string().uuid(m.uuid).nullable()
  ),
  collaboratorIds: z.array(z.string().uuid(m.uuid)).default([]),
  dueDate: z.preprocess(
    (v) => (!v || v === "") ? null : v,
    z.string().nullable()
  ),
  status: z.enum(["not_started", "in_progress", "done"], { message: m.enum }),
});

export type PlanItemFormValues = z.output<typeof planItemFormSchema>;

export const planItemCreateSchema = planItemFormSchema.extend({
  planId: z.string().uuid(m.uuid),
});

export type PlanItemCreateInput = z.output<typeof planItemCreateSchema>;
export type PlanItemUpdateInput = z.output<typeof planItemFormSchema>;
