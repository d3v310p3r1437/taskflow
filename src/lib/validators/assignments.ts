import { z } from "zod";
import { m } from "@/lib/validators/messages";

export const addAssignmentSchema = z.object({
  orgUnitId:  z.string().uuid(m.uuid),
  positionId: z.string().uuid(m.uuid).optional(),
  isPrimary:  z.coerce.boolean().default(false),
  isManager:  z.coerce.boolean().default(false),
});

export type AddAssignmentInput = z.output<typeof addAssignmentSchema>;

export const updateAssignmentSchema = z.object({
  isPrimary: z.coerce.boolean().default(false),
  isManager: z.coerce.boolean().default(false),
});

export type UpdateAssignmentInput = z.output<typeof updateAssignmentSchema>;
