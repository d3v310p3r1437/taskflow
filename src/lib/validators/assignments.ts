import { z } from "zod";
import { m } from "./messages";

export const addAssignmentSchema = z.object({
  orgUnitId:  z.string().min(1, m.required),
  positionId: z.string().optional(),
  isPrimary:  z.boolean().default(false),
  isManager:  z.boolean().default(false),
});

export type AddAssignmentInput = z.output<typeof addAssignmentSchema>;
