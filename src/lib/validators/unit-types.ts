import { z } from "zod";
import { m } from "./messages";

export const unitTypeFormSchema = z.object({
  name:       z.string().min(1, m.required).max(100, m.max(100)),
  icon:       z.string().max(50).optional().or(z.literal("")),
  orderIndex: z.coerce.number({ error: m.number }).int(m.integer).min(0, m.minNumber(0)),
  isActive:   z.boolean(),
});

export type UnitTypeFormValues = z.output<typeof unitTypeFormSchema>;
