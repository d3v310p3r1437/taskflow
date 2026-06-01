import { z } from "zod";
import { m } from "./messages";

export const fulfillmentFormSchema = z.object({
  percentage: z.coerce
    .number({ message: m.number })
    .min(0, m.minNumber(0))
    .max(100, m.maxNumber(100)),
  actualValue: z.preprocess(
    (v) => (!v || v === "") ? null : v,
    z.coerce.number({ message: m.number }).min(0, m.minNumber(0)).nullable()
  ),
  note: z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
});

export type FulfillmentFormValues = z.output<typeof fulfillmentFormSchema>;

export const rejectFulfillmentSchema = z.object({
  id: z.string().uuid(m.uuid),
  rejectionNote: z.string().min(1, m.required).max(1000, m.max(1000)),
});

export type RejectFulfillmentInput = z.output<typeof rejectFulfillmentSchema>;
