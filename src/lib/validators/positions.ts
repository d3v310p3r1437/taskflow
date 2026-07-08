import { z } from "zod";
import { m } from "./messages";

export const positionFormSchema = z.object({
  name:         z.string().min(1, m.required).max(255, m.max(255)),
  description:  z.string().max(1000, m.max(1000)).optional().or(z.literal("")),
  orgUnitId:    z.string().uuid(m.uuid).optional().or(z.literal("")),
  positionType: z.string().optional().or(z.literal("")),
  // "first" | "last" | <sibling uuid> — where to insert in the group
  insertAfter:  z.string().optional().or(z.literal("")),
});

export type PositionFormValues = z.output<typeof positionFormSchema>;
