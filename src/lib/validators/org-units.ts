import { z } from "zod";
import { m } from "./messages";

export const orgUnitFormSchema = z.object({
  name:       z.string().min(1, m.required).max(255, m.max(255)),
  code:       z.string().max(50, m.max(50)).optional().or(z.literal("")),
  unitTypeId: z.string().uuid(m.uuid).nullable().optional(),
  parentId:   z.string().uuid(m.uuid).nullable().optional(),
  orderIndex: z.coerce.number({ error: m.number }).int(m.integer).min(0, m.minNumber(0)),
  isActive:   z.boolean(),
});

export type OrgUnitFormValues = z.output<typeof orgUnitFormSchema>;
